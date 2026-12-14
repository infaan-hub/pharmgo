// DELETE /api/barcodes/[id] — remove an unsold label.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { canAccessMedicine } from "@/lib/pharmacy-access";
import {
  BarcodeError,
  deleteMedicineBarcode,
} from "@/services/barcode.service";
import { withRls } from "@/lib/rls";

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const row = await prisma.medicineBarcode.findUnique({
      where: { id },
      select: { medicine: { select: { pharmacyId: true } } },
    });
    if (!row || !canAccessMedicine(guard.user, row.medicine.pharmacyId)) {
      return json({ detail: "Barcode label not found." }, { status: 404 });
    }
    await deleteMedicineBarcode(id);
    return json({ detail: "Barcode label deleted." });
  } catch (err) {
    if (err instanceof BarcodeError)
      return json(
        { detail: err.message },
        { status: err.code === "conflict" ? 409 : err.code === "not_found" ? 404 : 400 },
      );
    return routeError(err);
  }
}

export const DELETE = withRls(handleDELETE);
