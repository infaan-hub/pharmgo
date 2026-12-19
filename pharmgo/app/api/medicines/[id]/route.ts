// GET/PATCH/DELETE /api/medicines/[id]

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import {
  requireExplorer,
  requireProductManager,
} from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { isValidCode128, normalizeBarcode } from "@/lib/barcodes";
import { normalizeGenericName } from "@/lib/generics";
import {
  CatalogError,
  getMedicine,
  medicineDTO,
  requireAccessibleMedicine,
} from "@/services/catalog";
import { ensureUnsoldUnitBarcodes } from "@/services/barcode.service";
import { withRls } from "@/lib/rls";
import { Prisma } from "@prisma/client";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireExplorer(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId)
      return json({ detail: "Medicine not found." }, { status: 404 });
    return json(await getMedicine(guard.user, medicineId));
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId)
      return json({ detail: "Medicine not found." }, { status: 404 });

    const existing = await requireAccessibleMedicine(guard.user, medicineId);
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    const data: Prisma.MedicineUpdateInput = {};
    if (typeof body.name === "string" && body.name.trim())
      data.name = body.name.trim();
    if (typeof body.brand === "string")
      data.brand = body.brand.trim() || null;
    if (body.generic_name !== undefined || body.genericName !== undefined) {
      data.genericName = normalizeGenericName(
        body.generic_name ?? body.genericName,
      );
    }
    if (body.strength !== undefined) {
      data.strength =
        typeof body.strength === "string" && body.strength.trim()
          ? body.strength.trim().slice(0, 120)
          : null;
    }
    if (typeof body.unit_of_measure === "string")
      data.unitOfMeasure = body.unit_of_measure.trim() || "each";
    if (typeof body.description === "string")
      data.description = body.description.trim();
    if (typeof body.image === "string") data.image = body.image || null;
    if (body.barcode_label_size === "30x20" || body.barcode_label_size === "40x25") {
      data.barcodeLabelSize = body.barcode_label_size;
    }
    if (typeof body.price === "number" || typeof body.price === "string") {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0)
        return json({ detail: "A valid price is required." }, { status: 400 });
      data.price = new Prisma.Decimal(price);
    }
    if (
      typeof body.cost_price === "number" ||
      typeof body.cost_price === "string"
    ) {
      const cost = Number(body.cost_price);
      if (!Number.isFinite(cost) || cost < 0)
        return json({ detail: "A valid cost price is required." }, { status: 400 });
      data.costPrice = new Prisma.Decimal(cost);
    }
    if (typeof body.quantity === "number" || typeof body.quantity === "string") {
      const qty = Number(body.quantity);
      if (!Number.isInteger(qty) || qty < 0)
        return json(
          { detail: "Quantity must be a nonnegative whole number." },
          { status: 400 },
        );
      data.quantity = qty;
    }
    if (typeof body.is_active === "boolean") data.isActive = body.is_active;
    if (body.batch_no !== undefined) {
      data.batchNo =
        typeof body.batch_no === "string" && body.batch_no.trim()
          ? body.batch_no.trim().slice(0, 60)
          : null;
    }
    if (body.expiry_date !== undefined) {
      if (body.expiry_date === null || body.expiry_date === "") {
        data.expiryDate = null;
      } else if (typeof body.expiry_date === "string") {
        const expiry = new Date(body.expiry_date);
        if (Number.isNaN(expiry.getTime())) {
          return json({ detail: "Invalid expiry date." }, { status: 400 });
        }
        data.expiryDate = expiry;
      }
    }
    if (body.package_size !== undefined) {
      if (body.package_size === null || body.package_size === "") {
        data.packageSize = null;
      } else {
        const size = Number(body.package_size);
        if (!Number.isInteger(size) || size < 1) {
          return json(
            { detail: "Pieces per package must be a positive whole number." },
            { status: 400 },
          );
        }
        data.packageSize = size;
      }
    }
    if (body.package_price !== undefined) {
      if (body.package_price === null || body.package_price === "") {
        data.packagePrice = null;
      } else {
        const value = Number(body.package_price);
        if (!Number.isFinite(value) || value < 0) {
          return json(
            { detail: "A valid package price is required." },
            { status: 400 },
          );
        }
        data.packagePrice = new Prisma.Decimal(value);
      }
    }
    if (body.package_cost !== undefined) {
      if (body.package_cost === null || body.package_cost === "") {
        data.packageCost = null;
      } else {
        const value = Number(body.package_cost);
        if (!Number.isFinite(value) || value < 0) {
          return json(
            { detail: "A valid package cost price is required." },
            { status: 400 },
          );
        }
        data.packageCost = new Prisma.Decimal(value);
      }
    }
    if (typeof body.requires_prescription === "boolean") {
      data.requiresPrescription = body.requires_prescription;
    }
    if (body.category_id !== undefined) {
      data.category =
        typeof body.category_id === "string" && /^\d+$/.test(body.category_id)
          ? { connect: { id: BigInt(body.category_id) } }
          : { disconnect: true };
    }
    if (typeof body.barcode === "string") {
      const barcode = normalizeBarcode(body.barcode);
      if (!barcode || !isValidCode128(barcode)) {
        return json(
          { detail: "Barcode must be printable Code 128 text (max 80 characters)." },
          { status: 400 },
        );
      }
      const clash = await prisma.medicine.findUnique({
        where: { barcode },
        select: { id: true },
      });
      if (clash && clash.id !== medicineId) {
        return json({ detail: "That barcode is already in use." }, { status: 409 });
      }
      data.barcode = barcode;
    }
    if (
      body.dosage_options &&
      typeof body.dosage_options === "object" &&
      !Array.isArray(body.dosage_options)
    ) {
      data.dosageOptions = body.dosage_options as Prisma.InputJsonValue;
    }

    const quantityIncrease =
      typeof data.quantity === "number" && data.quantity > existing.quantity;
    const effectiveBatchNo =
      data.batchNo === null
        ? null
        : typeof data.batchNo === "string"
          ? data.batchNo
          : existing.batchNo;
    const effectiveExpiry =
      data.expiryDate === null
        ? null
        : data.expiryDate instanceof Date
          ? data.expiryDate
          : existing.expiryDate;
    if (quantityIncrease && (!effectiveBatchNo || !effectiveExpiry || effectiveExpiry.getTime() <= Date.now())) {
      return json(
        { detail: "Set an active batch number and expiry date before increasing stock." },
        { status: 400 },
      );
    }

    const row = await prisma.medicine.update({
      where: { id: medicineId },
      data,
      include: {
        category: { select: { id: true, name: true } },
        pharmacy: { select: { name: true } },
      },
    });

    const syncLabels =
      quantityIncrease ||
      ((data.batchNo !== undefined || data.expiryDate !== undefined) &&
        Boolean(row.batchNo && row.expiryDate));
    await Promise.all([
      syncLabels
        ? ensureUnsoldUnitBarcodes(medicineId).catch(() => undefined)
        : Promise.resolve(),
      recordAuditLog({
        actorId: guard.user.id,
        action: "MEDICINE_UPDATED",
        entityType: "MEDICINE",
        entityId: medicineId.toString(),
        summary: `Medicine "${row.name}" updated by ${guard.user.fullName || guard.user.username}.`,
      }),
    ]);

    return json(medicineDTO(row));
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId)
      return json({ detail: "Medicine not found." }, { status: 404 });
    const existing = await requireAccessibleMedicine(guard.user, medicineId);

    const deletedSaleIds = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: bigint }>>`
        SELECT id
        FROM pharmgo_medicine
        WHERE id = ${medicineId}
        FOR UPDATE
      `;

      const relatedSales = await tx.saleItem.findMany({
        where: { medicineId },
        select: { saleId: true },
      });
      const saleIds = [...new Set(relatedSales.map(({ saleId }) => saleId))];
      if (saleIds.length > 0) {
        await tx.sale.deleteMany({
          where: { id: { in: saleIds } },
        });
      }

      await tx.medicine.delete({ where: { id: medicineId } });
      return saleIds;
    });

    await recordAuditLog({
      actorId: guard.user.id,
      action: "MEDICINE_DELETED",
      entityType: "MEDICINE",
      entityId: medicineId.toString(),
      summary: `Medicine "${existing.name}" and ${deletedSaleIds.length} related sale transaction(s) permanently deleted by ${guard.user.fullName || guard.user.username}.`,
      metadata: { deletedSaleIds: deletedSaleIds.map(String) },
    });

    return json({
      detail: "Medicine and related sales permanently deleted.",
    });
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const PATCH = withRls(handlePATCH);
export const DELETE = withRls(handleDELETE);
