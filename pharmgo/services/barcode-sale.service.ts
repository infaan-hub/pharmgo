// Barcode-level sale helpers.
//
// The dispenser POS scans one label per physical unit. Checkout uses
// these helpers to resolve every scanned code, build authoritative sale
// lines from PostgreSQL prices, and stamp the exact labels as sold inside
// the same transaction as the stock deduction. Older medicine-quantity
// checkouts consume unsold unit labels FIFO so the barcode viewer stays
// in sync with stock.

import { Prisma } from "@prisma/client";
import { normalizeBarcode } from "@/lib/barcodes";
import { isMissingBarcodeTable } from "@/services/barcode.service";

export type BarcodeSaleErrorCode =
  | "invalid"
  | "not_found"
  | "sold"
  | "inactive"
  | "unavailable";

export class BarcodeSaleError extends Error {
  constructor(
    message: string,
    public code: BarcodeSaleErrorCode = "invalid",
  ) {
    super(message);
    this.name = "BarcodeSaleError";
  }
}

export interface ScannedBarcodeInput {
  barcode: string;
  /** Units to take for this scan (set-quantity flow). Defaults to the
   *  label's own quantity multiplier. */
  quantity?: number;
}

export interface ResolvedScannedBarcode {
  barcode: string;
  medicineId: bigint;
  medicineName: string;
  unitPrice: Prisma.Decimal;
  stock: number;
  isActive: boolean;
  quantityMultiplier: number;
  /** True when the scanned row is one piece (a per-unit label). */
  isUnitLabel: boolean;
  unitId: string | null;
  isPrimary: boolean;
  recordId: string | null;
  batchNo: string | null;
  expiryDate: Date | null;
}

const medicineSelect = {
  id: true,
  name: true,
  price: true,
  quantity: true,
  isActive: true,
  barcode: true,
} satisfies Prisma.MedicineSelect;

const barcodeSelect = {
  id: true,
  medicineId: true,
  barcode: true,
  unitId: true,
  quantityMultiplier: true,
  isPrimary: true,
  batchNo: true,
  expiryDate: true,
  soldAt: true,
  medicine: { select: medicineSelect },
} satisfies Prisma.MedicineBarcodeSelect;

async function findBarcodeRecord(
  tx: Prisma.TransactionClient,
  barcode: string,
) {
  try {
    return await tx.medicineBarcode.findFirst({
      where: { OR: [{ barcode }, { legacyBarcode: barcode }] },
      select: barcodeSelect,
    });
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
    return null;
  }
}

export async function resolveScannedBarcodes(
  tx: Prisma.TransactionClient,
  rawBarcodes: Array<string | ScannedBarcodeInput>,
): Promise<ResolvedScannedBarcode[]> {
  const resolved: ResolvedScannedBarcode[] = [];
  const seenRecords = new Set<string>();

  for (const raw of rawBarcodes) {
    const entry: ScannedBarcodeInput =
      typeof raw === "string" ? { barcode: raw } : raw;
    const barcode = normalizeBarcode(entry.barcode);
    if (!barcode) continue;
    const requestedQuantity =
      entry.quantity !== undefined &&
      Number.isFinite(entry.quantity) &&
      entry.quantity > 0
        ? entry.quantity
        : undefined;

    const row = await findBarcodeRecord(tx, barcode);
    if (row) {
      if (row.soldAt) {
        throw new BarcodeSaleError(
          `Barcode ${barcode} was already sold.`,
          "sold",
        );
      }
      if (seenRecords.has(row.id)) {
        throw new BarcodeSaleError(
          `Barcode ${barcode} was scanned more than once.`,
          "invalid",
        );
      }
      seenRecords.add(row.id);
      if (!row.batchNo?.trim() || !row.expiryDate) {
        throw new BarcodeSaleError(
          `Barcode ${barcode} has no batch and expiry record. Ask a manager to assign the stock batch before selling it.`,
          "unavailable",
        );
      }
      if (row.expiryDate.getTime() <= Date.now()) {
        throw new BarcodeSaleError(
          `Barcode ${barcode} (${row.medicine.name}) is expired and cannot be sold.`,
          "invalid",
        );
      }
      resolved.push({
        barcode: row.barcode,
        medicineId: row.medicineId,
        medicineName: row.medicine.name,
        unitPrice: new Prisma.Decimal(row.medicine.price),
        stock: row.medicine.quantity,
        isActive: row.medicine.isActive,
        quantityMultiplier: requestedQuantity ?? Number(row.quantityMultiplier),
        isUnitLabel:
          !row.isPrimary && Number(row.quantityMultiplier) === 1,
        unitId: row.unitId,
        isPrimary: row.isPrimary,
        recordId: row.id,
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
      });
      continue;
    }

    // Primary catalogue code (no per-unit label row matched).
    const medicine = await tx.medicine.findUnique({
      where: { barcode },
      select: medicineSelect,
    });
    if (!medicine) {
      throw new BarcodeSaleError(
        `Barcode ${barcode} was not found.`,
        "not_found",
      );
    }
    resolved.push({
      barcode,
      medicineId: medicine.id,
      medicineName: medicine.name,
      unitPrice: new Prisma.Decimal(medicine.price),
      stock: medicine.quantity,
      isActive: medicine.isActive,
      quantityMultiplier: requestedQuantity ?? 1,
      isUnitLabel: false,
      unitId: null,
      isPrimary: true,
      recordId: null,
      batchNo: null,
      expiryDate: null,
    });
  }

  return resolved;
}

async function markUnitBarcodesSold(
  tx: Prisma.TransactionClient,
  saleId: bigint,
  recordIds: string[],
): Promise<void> {
  const now = new Date();
  for (const recordId of recordIds) {
    const updated = await tx.medicineBarcode.updateMany({
      where: {
        id: recordId,
        soldAt: null,
        isPrimary: false,
        quantityMultiplier: 1,
        batchNo: { not: "" },
        expiryDate: { gt: now },
      },
      data: { soldAt: now, saleId },
    });
    if (updated.count === 0) {
      throw new BarcodeSaleError(
        "One of the scanned barcodes was already sold. Please rescan the item.",
        "sold",
      );
    }
  }
}

/**
 * Consume `count` unexpired unit labels of one medicine FIFO (same batch
 * first when given). A shortage blocks checkout so untracked/expired stock
 * cannot be sold through the aggregate medicine quantity.
 */
async function consumeUnitLabels(
  tx: Prisma.TransactionClient,
  saleId: bigint,
  medicineId: bigint,
  count: number,
  batchNo: string | null,
  now: Date,
): Promise<void> {
  let remaining = count;
  if (remaining <= 0) return;

  // Per-piece labels are the batch ledger used by POS. Never mint synthetic
  // sold labels to cover a shortage: that would allow checkout to consume
  // expired or untracked stock while the aggregate medicine count looks valid.
  const unitWhere = {
    medicineId,
    soldAt: null,
    isPrimary: false,
    quantityMultiplier: 1,
    batchNo: { not: "" },
    expiryDate: { gt: now },
  };

  if (batchNo) {
    const sameBatch = await tx.medicineBarcode.findMany({
      where: { ...unitWhere, batchNo },
      select: { id: true },
      orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      take: remaining,
    });
    if (sameBatch.length > 0) {
      await markUnitBarcodesSold(tx, saleId, sameBatch.map((u) => u.id));
      remaining -= sameBatch.length;
    }
  }

  if (remaining > 0) {
    const eligible = await tx.medicineBarcode.findMany({
      where: unitWhere,
      select: { id: true },
      orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      take: remaining,
    });
    if (eligible.length > 0) {
      await markUnitBarcodesSold(tx, saleId, eligible.map((u) => u.id));
      remaining -= eligible.length;
    }
  }

  if (remaining > 0) {
    throw new BarcodeSaleError(
      `Only ${count - remaining} unexpired, available unit label(s) exist for this medicine. Receive stock with its batch and expiry before selling more.`,
      "unavailable",
    );
  }
}

/** Stamp the exact labels the cashier scanned as sold. Every piece the
 *  scans consume is covered by a unit label too, so a set-quantity scan
 *  (or a pack label) retires all of its fellow unit codes at once. */
export async function markScannedBarcodesSold(
  tx: Prisma.TransactionClient,
  saleId: bigint,
  scans: ResolvedScannedBarcode[],
): Promise<void> {
  const now = new Date();
  const recordIds = scans
    .map((s) => s.recordId)
    .filter((id): id is string => Boolean(id));
  if (recordIds.length > 0) {
    await markUnitBarcodesSold(tx, saleId, recordIds);
  }

  // Each set-quantity scan takes its fellow pieces from the same batch
  // first, then eligible FEFO stock. Keep scans separate so two batches in
  // one cart reserve and consume the same labels in the same order.
  for (const scan of scans) {
    await consumeUnitLabels(
      tx,
      saleId,
      scan.medicineId,
      scan.quantityMultiplier - 1,
      scan.batchNo,
      now,
    );
  }
}

/**
 * For quantity-based checkouts: consume unexpired unit labels FIFO per
 * medicine. Expired or untracked units fail closed.
 */
export async function markSaleBarcodesSold(
  tx: Prisma.TransactionClient,
  saleId: bigint,
  quantities: Map<bigint, number>,
): Promise<void> {
  const now = new Date();
  for (const [medicineId, quantity] of quantities.entries()) {
    await consumeUnitLabels(tx, saleId, medicineId, quantity, null, now);
  }
}

/** Release every label stamped by a sale (sale cancelled → restocked). */
export async function releaseSaleBarcodes(
  tx: Prisma.TransactionClient,
  saleId: bigint,
): Promise<void> {
  await tx.medicineBarcode
    .updateMany({
      where: { saleId, soldAt: { not: null } },
      data: { soldAt: null, saleId: null },
    })
    .catch(() => undefined);
}
