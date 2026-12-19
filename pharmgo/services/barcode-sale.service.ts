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
  legacyBarcode: true,
  unitId: true,
  quantityMultiplier: true,
  isPrimary: true,
  batchNo: true,
  expiryDate: true,
  soldAt: true,
  medicine: { select: medicineSelect },
} satisfies Prisma.MedicineBarcodeSelect;

type BarcodeRow = Prisma.MedicineBarcodeGetPayload<{
  select: typeof barcodeSelect;
}>;

type MedicineRow = Prisma.MedicineGetPayload<{
  select: typeof medicineSelect;
}>;

interface NormalizedScan {
  barcode: string;
  requestedQuantity: number | undefined;
}

export async function resolveScannedBarcodes(
  tx: Prisma.TransactionClient,
  rawBarcodes: Array<string | ScannedBarcodeInput>,
): Promise<ResolvedScannedBarcode[]> {
  const scans: NormalizedScan[] = [];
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
    scans.push({ barcode, requestedQuantity });
  }
  if (scans.length === 0) return [];

  const codes = Array.from(new Set(scans.map((scan) => scan.barcode)));

  // Load matching label rows in one query (graceful when the barcode table
  // has not been migrated yet, matching the old per-scan fallback).
  let labelRows: BarcodeRow[] = [];
  try {
    labelRows = await tx.medicineBarcode.findMany({
      where: {
        OR: [{ barcode: { in: codes } }, { legacyBarcode: { in: codes } }],
      },
      select: barcodeSelect,
    });
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
    labelRows = [];
  }
  const labelByBarcode = new Map<string, BarcodeRow>();
  const labelByLegacy = new Map<string, BarcodeRow>();
  for (const row of labelRows) {
    labelByBarcode.set(row.barcode, row);
    if (row.legacyBarcode) labelByLegacy.set(row.legacyBarcode, row);
  }

  const unmatchedCodes = codes.filter(
    (code) => !labelByBarcode.has(code) && !labelByLegacy.has(code),
  );
  const medicineByBarcode = new Map<string, MedicineRow>();
  if (unmatchedCodes.length > 0) {
    const medicines = await tx.medicine.findMany({
      where: { barcode: { in: unmatchedCodes } },
      select: medicineSelect,
    });
    for (const medicine of medicines) {
      medicineByBarcode.set(medicine.barcode, medicine);
    }
  }

  const resolved: ResolvedScannedBarcode[] = [];
  const seenRecords = new Set<string>();

  for (const scan of scans) {
    const { barcode, requestedQuantity } = scan;
    const row = labelByBarcode.get(barcode) ?? labelByLegacy.get(barcode);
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
    const medicine = medicineByBarcode.get(barcode);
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
  if (recordIds.length === 0) return;
  const now = new Date();
  const updated = await tx.medicineBarcode.updateMany({
    where: {
      id: { in: recordIds },
      soldAt: null,
      isPrimary: false,
      quantityMultiplier: 1,
      batchNo: { not: "" },
      expiryDate: { gt: now },
    },
    data: { soldAt: now, saleId },
  });
  if (updated.count !== recordIds.length) {
    throw new BarcodeSaleError(
      "One of the scanned barcodes was already sold. Please rescan the item.",
      "sold",
    );
  }
}

/**
 * Consume `count` unexpired unit labels of one medicine FIFO (same batch
 * first when given). A shortage blocks checkout so untracked/expired stock
 * cannot be sold through the aggregate medicine quantity.
 *
 * Runs as one atomic statement: rows are locked and stamped sold, so
 * concurrent checkouts cannot claim the same physical label.
 */
async function consumeUnitLabels(
  tx: Prisma.TransactionClient,
  saleId: bigint,
  medicineId: bigint,
  count: number,
  batchNo: string | null,
  now: Date,
): Promise<void> {
  if (count <= 0) return;

  // Per-piece labels are the batch ledger used by POS. Never mint synthetic
  // sold labels to cover a shortage: that would allow checkout to consume
  // expired or untracked stock while the aggregate medicine count looks valid.
  const updated = await tx.$executeRaw`
    WITH picked AS (
      SELECT id
      FROM pharmgo_medicinebarcode
      WHERE medicine_id = ${medicineId}
        AND sold_at IS NULL
        AND is_primary = false
        AND quantity_multiplier = 1
        AND batch_no IS NOT NULL
        AND batch_no <> ''
        AND expiry_date > ${now}
        ${batchNo ? Prisma.sql`AND batch_no = ${batchNo}` : Prisma.empty}
      ORDER BY ${
        batchNo ? Prisma.sql`(batch_no = ${batchNo}) DESC,` : Prisma.empty
      }
               expiry_date ASC,
               created_at ASC
      LIMIT ${count}
      FOR UPDATE
    )
    UPDATE pharmgo_medicinebarcode b
    SET sold_at = ${now},
        sale_id = ${saleId}
    FROM picked
    WHERE b.id = picked.id
  `;

  if (updated < count) {
    throw new BarcodeSaleError(
      `Only ${updated} unexpired, available unit label(s) exist for this medicine. Receive stock with its batch and expiry before selling more.`,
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
