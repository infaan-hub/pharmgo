import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import {
  canAccessMedicine,
  isPharmacyStaffRole,
  medicineScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";
import { parsePagination, pageEnvelope } from "@/lib/pagination";
import {
  notifyManagersStockAdded,
  notifyStockLevelCrossing,
  notifyPharmacyUsers,
} from "@/lib/notifications";
import {
  ensureUnsoldUnitBarcodes,
  resolveBarcode,
} from "@/services/barcode.service";
import { medicineDTO } from "@/services/catalog";

export type AdjustmentReason =
  | "DAMAGED"
  | "LOST"
  | "EXPIRED"
  | "COUNT"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT";

export class StockError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "StockError";
  }
}

export function movementDTO(m: {
  id: bigint;
  medicineId: bigint;
  saleItemId: bigint | null;
  performedById: bigint | null;
  reference: string | null;
  notes: string | null;
  quantity: number;
  movementType: string;
  date: Date;
  medicine?: { name: string; barcode: string; pharmacyId: bigint | null } | null;
  performedBy?: { fullName: string; username: string } | null;
}) {
  return {
    id: m.id.toString(),
    medicine_id: m.medicineId.toString(),
    medicine_name: m.medicine?.name ?? null,
    medicine_barcode: m.medicine?.barcode ?? null,
    pharmacy_id: m.medicine?.pharmacyId?.toString() ?? null,
    sale_item_id: m.saleItemId?.toString() ?? null,
    performed_by: m.performedById?.toString() ?? null,
    performed_by_name: m.performedBy
      ? m.performedBy.fullName || m.performedBy.username
      : null,
    reference: m.reference,
    notes: m.notes,
    quantity: m.quantity,
    movement_type: m.movementType,
    date: m.date.toISOString(),
  };
}

export async function listStock(user: CurrentUser, query: {
  page?: string;
  page_size?: string;
  pharmacy_id?: string;
  search?: string;
  low_only?: string;
}, origin: string) {
  const pagination = parsePagination(query);
  const requested =
    query.pharmacy_id && /^\d+$/.test(query.pharmacy_id)
      ? BigInt(query.pharmacy_id)
      : null;
  const where: Prisma.MedicineWhereInput = {
    ...medicineScopeWhere(user, requested),
    isActive: true,
  };
  if (query.low_only === "true" || query.low_only === "1") {
    where.quantity = { lte: 10 };
  }
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { barcode: { contains: query.search, mode: "insensitive" } },
      { brand: { contains: query.search, mode: "insensitive" } },
      { genericName: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const [count, rows] = await Promise.all([
    prisma.medicine.count({ where }),
    prisma.medicine.findMany({
      where,
      orderBy: [{ quantity: "asc" }, { name: "asc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      include: {
        category: { select: { id: true, name: true } },
        pharmacy: { select: { name: true } },
      },
    }),
  ]);
  return pageEnvelope(
    rows.map(medicineDTO),
    count,
    pagination,
    origin,
    "/api/stock",
  );
}

export interface MovementQuery {
  page?: string;
  page_size?: string;
  type?: string;
  medicine_id?: string;
  performed_by_id?: string;
  pharmacy_id?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
}

export async function listMovements(
  user: CurrentUser,
  query: MovementQuery,
  origin: string,
) {
  const pagination = parsePagination(query);
  const requested =
    query.pharmacy_id && /^\d+$/.test(query.pharmacy_id)
      ? BigInt(query.pharmacy_id)
      : null;
  const scopeWhere = medicineScopeWhere(user, requested);

  const where: Prisma.StockMovementWhereInput = {};
  if (Object.keys(scopeWhere).length > 0) {
    where.medicine = scopeWhere;
  }
  if (query.type) where.movementType = query.type;
  if (query.medicine_id && /^\d+$/.test(query.medicine_id)) {
    where.medicineId = BigInt(query.medicine_id);
  }
  if (query.performed_by_id && /^\d+$/.test(query.performed_by_id)) {
    where.performedById = BigInt(query.performed_by_id);
  }
  if (query.search) {
    where.medicine = {
      ...(where.medicine as object),
      OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { barcode: { contains: query.search, mode: "insensitive" } },
      ],
    };
  }
  if (query.date_from || query.date_to) {
    where.date = {
      ...(query.date_from ? { gte: new Date(query.date_from) } : {}),
      ...(query.date_to ? { lte: new Date(query.date_to) } : {}),
    };
  }

  const [count, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      include: {
        medicine: {
          select: { name: true, barcode: true, pharmacyId: true },
        },
        performedBy: { select: { fullName: true, username: true } },
      },
    }),
  ]);

  return pageEnvelope(
    rows.map(movementDTO),
    count,
    pagination,
    origin,
    "/api/stock/movements",
  );
}

export interface AdjustmentInput {
  medicineId: bigint;
  reason: AdjustmentReason;
  quantity: number;
  notes?: string;
}

/**
 * Transactional stock adjustment. Never allows negative stock.
 * COUNT reconciles a physical count (quantity = counted units on hand);
 * DAMAGED/LOST/EXPIRED/ADJUSTMENT_OUT remove units; ADJUSTMENT_IN adds.
 */
export async function adjustStock(user: CurrentUser, input: AdjustmentInput) {
  const { medicineId, reason, quantity } = input;
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 500_000) {
    throw new StockError("Quantity must be a whole number between 0 and 500000.");
  }

  const result = await prisma.$transaction(async (tx) => {
    const medicine = await tx.medicine.findUnique({
      where: { id: medicineId },
      select: {
        id: true, name: true, quantity: true, pharmacyId: true, barcode: true,
        batchNo: true, expiryDate: true,
      },
    });
    if (!medicine) throw new StockError("Medicine not found.", 404);
    if (!canAccessMedicine(user, medicine.pharmacyId)) {
      throw new StockError("Medicine not found.", 404);
    }

    const previous = medicine.quantity;
    let delta: number;
    let movementQuantity: number;
    let newQuantity: number;

    if (reason === "COUNT") {
      delta = quantity - previous;
      movementQuantity = delta;
      newQuantity = quantity;
    } else if (reason === "ADJUSTMENT_IN") {
      delta = quantity;
      movementQuantity = quantity;
      newQuantity = previous + quantity;
    } else {
      delta = -quantity;
      movementQuantity = quantity;
      newQuantity = previous - quantity;
    }

    if (
      delta > 0 &&
      (!medicine.batchNo || !medicine.expiryDate || medicine.expiryDate.getTime() <= Date.now())
    ) {
      throw new StockError("Set an active batch number and expiry date before adding stock.");
    }

    if (newQuantity < 0) {
      throw new StockError(
        `Insufficient stock for "${medicine.name}". Available: ${previous}, requested: ${Math.abs(delta)}.`,
        409,
      );
    }

    if (delta < 0) {
      const removedUnits = -delta;
      const now = new Date();
      const unitLabels = await tx.medicineBarcode.findMany({
        where: {
          medicineId,
          soldAt: null,
          isPrimary: false,
          quantityMultiplier: 1,
          ...(reason === "EXPIRED"
            ? { batchNo: { not: "" }, expiryDate: { lte: now } }
            : {}),
        },
        select: { id: true },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        take: removedUnits,
      });
      if (unitLabels.length < removedUnits) {
        throw new StockError(
          reason === "EXPIRED"
            ? `Only ${unitLabels.length} expired, batch-tracked unit(s) are available to write off for "${medicine.name}".`
            : `Only ${unitLabels.length} tracked unit label(s) are available to remove for "${medicine.name}". Reconcile the batch labels before adjusting stock.`,
          409,
        );
      }
      const marked = await tx.medicineBarcode.updateMany({
        where: {
          id: { in: unitLabels.map((label) => label.id) },
          soldAt: null,
        },
        data: { soldAt: now },
      });
      if (marked.count !== unitLabels.length) {
        throw new StockError(
          "Stock labels changed during adjustment. Recount and retry.",
          409,
        );
      }

      const updated = await tx.medicine.updateMany({
        where: { id: medicineId, quantity: { gte: -delta } },
        data: { quantity: { decrement: -delta } },
      });
      if (updated.count === 0) {
        throw new StockError(
          `Insufficient stock for "${medicine.name}". Please recount and retry.`,
          409,
        );
      }
    } else if (delta > 0) {
      await tx.medicine.update({
        where: { id: medicineId },
        data: { quantity: { increment: delta } },
      });
    }

    const movement = await tx.stockMovement.create({
      data: {
        medicineId,
        quantity: movementQuantity,
        movementType: reason,
        performedById: user.id,
        notes: input.notes?.trim() || null,
        reference: reason === "COUNT" ? `COUNT-${medicineId.toString()}` : null,
      },
    });

    return { medicine, previous, newQuantity, delta, movement };
  });

  // Post-commit side effects are independent; run them concurrently.
  const sideEffects: Array<Promise<unknown>> = [
    recordAuditLog({
      actorId: user.id,
      action: `STOCK_${input.reason}`,
      entityType: "MEDICINE",
      entityId: medicineId.toString(),
      summary: `Stock ${input.reason.toLowerCase().replace(/_/g, " ")} for "${result.medicine.name}": ${result.previous} → ${result.newQuantity}.`,
      metadata: { reason, quantity, notes: input.notes ?? null },
    }),
  ];
  // Labels for any new units (best-effort reconciliation).
  if (result.delta > 0) {
    sideEffects.push(ensureUnsoldUnitBarcodes(medicineId).catch(() => undefined));
  }
  if (result.delta < 0) {
    sideEffects.push(
      notifyStockLevelCrossing({
        productId: medicineId,
        productName: result.medicine.name,
        pharmacyId: result.medicine.pharmacyId,
        previousQuantity: result.previous,
        newQuantity: result.newQuantity,
        excludeUserId: user.id,
      }).catch(() => undefined),
    );
    if (reason === "DAMAGED" || reason === "LOST" || reason === "EXPIRED") {
      sideEffects.push(
        notifyPharmacyUsers(result.medicine.pharmacyId, ["manager"], {
          type: "STOCK_WRITE_OFF",
          severity: "warning",
          title: `${reason === "EXPIRED" ? "Expired" : reason === "DAMAGED" ? "Damaged" : "Lost"} stock written off`,
          body: `${quantity} unit(s) of "${result.medicine.name}" were written off (${reason.toLowerCase()}) by ${user.fullName || user.username}.`,
          linkPath: `/medicines/${medicineId.toString()}`,
          entityType: "MEDICINE",
          entityId: medicineId.toString(),
          excludeUserId: user.id,
        }).catch(() => undefined),
      );
    }
  }
  if (result.delta > 0) {
    sideEffects.push(
      notifyManagersStockAdded({
        medicineId,
        medicineName: result.medicine.name,
        pharmacyId: result.medicine.pharmacyId,
        quantity: result.delta,
        actorId: user.id,
        actorName: user.fullName || user.username,
      }).catch(() => undefined),
    );
  }
  await Promise.all(sideEffects);

  return {
    ...movementDTO({
      ...result.movement,
      medicine: {
        name: result.medicine.name,
        barcode: result.medicine.barcode,
        pharmacyId: result.medicine.pharmacyId,
      },
    }),
    previous_quantity: result.previous,
    new_quantity: result.newQuantity,
  };
}

/** Receive (IN) or issue (OUT) stock by scanning a barcode. */
export async function adjustStockByBarcode(
  user: CurrentUser,
  input: { barcode: string; type: "IN" | "OUT"; quantity?: number; notes?: string },
) {
  const resolved = await resolveBarcode(input.barcode);
  if (!resolved) throw new StockError("Barcode not found.", 404);
  const medicineId = BigInt(resolved.medicine.id);
  if (isPharmacyStaffRole(user.role)) {
    const owner = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { pharmacyId: true },
    });
    if (!owner || !canAccessMedicine(user, owner.pharmacyId)) {
      throw new StockError("Medicine belongs to another pharmacy.", 403);
    }
  }

  const quantity = input.quantity ?? resolved.packaging.quantityMultiplier;
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new StockError("Quantity must be a positive whole number.", 400);
  }

  const reason: AdjustmentReason =
    input.type === "IN" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT";
  const result = await adjustStock(user, {
    medicineId,
    reason,
    quantity,
    notes: input.notes ?? `Barcode ${input.type} (${resolved.barcode})`,
  });
  return {
    ...result,
    barcode: resolved.barcode,
    medicine_name: resolved.medicine.name,
  };
}
