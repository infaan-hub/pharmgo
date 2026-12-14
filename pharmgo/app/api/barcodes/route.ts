// GET /api/barcodes — bulk label studio list (pharmacy-scoped).
// POST /api/barcodes — create a pack/unit label.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import {
  canAccessMedicine,
  resolvePharmacyScope,
} from "@/lib/pharmacy-access";
import {
  BarcodeError,
  createMedicineBarcode,
  listAllBarcodes,
} from "@/services/barcode.service";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const requested =
      sp.get("pharmacy_id") && /^\d+$/.test(sp.get("pharmacy_id")!)
        ? BigInt(sp.get("pharmacy_id")!)
        : null;
    const scope = resolvePharmacyScope(guard.user, requested);
    const pharmacyId = scope.type === "pharmacy" ? scope.pharmacyId : undefined;
    return json(await listAllBarcodes(pharmacyId));
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const medicineIdRaw =
      typeof body?.medicine_id === "string"
        ? body.medicine_id
        : typeof body?.medicineId === "string"
          ? body.medicineId
          : "";
    if (!/^\d+$/.test(medicineIdRaw)) {
      return json({ detail: "A valid medicine_id is required." }, { status: 400 });
    }
    const medicineId = BigInt(medicineIdRaw);
    const medicine = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { pharmacyId: true },
    });
    if (!medicine || !canAccessMedicine(guard.user, medicine.pharmacyId)) {
      return json({ detail: "Medicine not found." }, { status: 404 });
    }

    const row = await createMedicineBarcode({
      medicineId,
      barcode: typeof body?.barcode === "string" ? body.barcode : undefined,
      unitId: typeof body?.unit_id === "string" ? body.unit_id : undefined,
      quantityMultiplier:
        typeof body?.quantity_multiplier === "number"
          ? body.quantity_multiplier
          : undefined,
      isPrimary: body?.is_primary === true,
      batchNo:
        typeof body?.batch_no === "string" ? body.batch_no : null,
      expiryDate:
        typeof body?.expiry_date === "string"
          ? new Date(body.expiry_date)
          : null,
    });

    return json(
      {
        id: row.id,
        medicine_id: row.medicineId.toString(),
        barcode: row.barcode,
        unit_id: row.unitId,
        quantity_multiplier: Number(row.quantityMultiplier),
        is_primary: row.isPrimary,
        batch_no: row.batchNo,
        expiry_date: row.expiryDate?.toISOString() ?? null,
      },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof BarcodeError)
      return json({ detail: err.message }, { status: err.code === "conflict" ? 409 : err.code === "not_found" ? 404 : 400 });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
