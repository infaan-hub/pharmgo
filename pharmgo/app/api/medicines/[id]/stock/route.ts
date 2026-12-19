// POST /api/medicines/[id]/stock — add units, minting one barcode label
// per added unit (with optional batch/expiry for the whole intake).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { notifyManagersStockAdded } from "@/lib/notifications";
import { CatalogError, medicineDTO, requireAccessibleMedicine } from "@/services/catalog";
import { generateUnitBarcodes } from "@/services/barcode.service";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    const existing = await requireAccessibleMedicine(guard.user, medicineId);

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const quantity = Number(body?.quantity ?? 0);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 500_000) {
      return json(
        { detail: "Quantity must be a positive whole number." },
        { status: 400 },
      );
    }
    const batchNo =
      typeof body?.batch_no === "string" && body.batch_no.trim()
        ? body.batch_no.trim().slice(0, 60)
        : null;
    const expiryDate =
      typeof body?.expiry_date === "string" && body.expiry_date.trim()
        ? new Date(body.expiry_date)
        : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) {
      return json({ detail: "Invalid expiry date." }, { status: 400 });
    }
    if (!batchNo || !expiryDate) {
      return json(
        { detail: "Enter a batch number and expiry date for every stock receipt." },
        { status: 400 },
      );
    }
    if (expiryDate.getTime() <= Date.now()) {
      return json({ detail: "Expired stock cannot be received for sale." }, { status: 400 });
    }

    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.medicine.update({
        where: { id: medicineId },
        data: {
          quantity: { increment: quantity },
          batchNo,
          expiryDate,
        },
        include: {
          category: { select: { id: true, name: true } },
          pharmacy: { select: { name: true } },
        },
      });

      let codes: string[];
      try {
        codes = await generateUnitBarcodes(quantity, tx);
      } catch {
        codes = Array.from(
          { length: quantity },
          (_, i) =>
            `${existing.barcode}-IN-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        );
      }

      await tx.medicineBarcode.createMany({
        data: codes.map((barcode) => ({
          medicineId,
          barcode,
          unitId: existing.unitOfMeasure ?? "each",
          isPrimary: false,
          batchNo,
          expiryDate,
        })),
      });

      await tx.stockMovement.create({
        data: {
          medicineId,
          quantity,
          movementType: "IN",
          performedById: guard.user.id,
          reference: batchNo ? `BATCH-${batchNo}` : null,
          notes:
            typeof body?.notes === "string" && body.notes.trim()
              ? body.notes.trim()
              : "Stock received",
        },
      });

      return updated;
    });

    await Promise.all([
      recordAuditLog({
        actorId: guard.user.id,
        action: "STOCK_IN",
        entityType: "MEDICINE",
        entityId: medicineId.toString(),
        summary: `${quantity} unit(s) of "${existing.name}" received${batchNo ? ` (batch ${batchNo})` : ""}.`,
        metadata: {
          quantity,
          batchNo,
          expiryDate: expiryDate?.toISOString() ?? null,
        },
      }),
      notifyManagersStockAdded({
        medicineId,
        medicineName: existing.name,
        pharmacyId: existing.pharmacyId,
        quantity,
        actorId: guard.user.id,
        actorName: guard.user.fullName || guard.user.username,
      }).catch(() => undefined),
    ]);

    return json(medicineDTO(row), { status: 201 });
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
