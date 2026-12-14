// GET /api/medicines/[id]/barcodes — unsold labels for one medicine.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorer } from "@/lib/auth/request";
import { listMedicineBarcodes } from "@/services/barcode.service";
import { CatalogError, requireAccessibleMedicine } from "@/services/catalog";
import { withRls } from "@/lib/rls";

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireExplorer(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id)) return json({ detail: "Medicine not found." }, { status: 404 });
    const medicineId = BigInt(id);
    await requireAccessibleMedicine(guard.user, medicineId);
    const rows = await listMedicineBarcodes(medicineId);
    return json(
      rows.map((b) => ({
        id: b.id,
        medicine_id: b.medicineId.toString(),
        barcode: b.barcode,
        legacy_barcode: b.legacyBarcode,
        unit_id: b.unitId,
        quantity_multiplier: Number(b.quantityMultiplier),
        is_primary: b.isPrimary,
        batch_no: b.batchNo,
        expiry_date: b.expiryDate?.toISOString() ?? null,
        sold_at: b.soldAt?.toISOString() ?? null,
      })),
    );
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
