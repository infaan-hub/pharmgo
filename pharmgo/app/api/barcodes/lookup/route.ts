// GET /api/barcodes/lookup/?barcode= — resolve a scan for POS/stock.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { canAccessMedicine, isPharmacyStaffRole } from "@/lib/pharmacy-access";
import { resolveBarcode } from "@/services/barcode.service";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const barcode = request.nextUrl.searchParams.get("barcode") ?? "";
    if (!barcode.trim()) {
      return json({ detail: "A barcode query parameter is required." }, { status: 400 });
    }
    const result = await resolveBarcode(barcode);
    if (!result) {
      return json({ detail: "Barcode not found." }, { status: 404 });
    }
    if (isPharmacyStaffRole(guard.user.role)) {
      const owner = await prisma.medicine.findUnique({
        where: { id: BigInt(result.medicine.id) },
        select: { pharmacyId: true },
      });
      if (!owner || !canAccessMedicine(guard.user, owner.pharmacyId)) {
        return json({ detail: "Barcode not found." }, { status: 404 });
      }
    }
    return json(result);
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
