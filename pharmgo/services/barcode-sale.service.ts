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
  | "inactive";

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
      if (row.expiryDate && row.expiryDate.getTime() <= Date.now()) {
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
      where: { id: recordId, soldAt: null },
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
 * Consume `count` unit labels of one medicine FIFO (same batch first when
 * given). Any shortfall (legacy stock never labelled) is recorded as
 * already-sold labels so the viewer never drifts from quantity.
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

  const unitWhere = {
    medicineId,
    soldAt: null,
    isPrimary: false,
    quantityMultiplier: 1,
  };

  if (batchNo) {
    const sameBatch = await tx.medicineBarcode
      .findMany({
        where: { ...unitWhere, batchNo },
        select: { id: true },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        take: remaining,
      })
      .catch(() => [] as { id: string }[]);
    if (sameBatch.length > 0) {
      await markUnitBarcodesSold(
        tx,
        saleId,
        sameBatch.map((u) => u.id),
      );
      remaining -= sameBatch.length;
    }
  }

  if (remaining > 0) {
    const unsold = await tx.medicineBarcode
      .findMany({
        where: unitWhere,
        select: { id: true },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        take: remaining,
      })
      .catch(() => [] as { id: string }[]);
    if (unsold.length > 0) {
      await markUnitBarcodesSold(
        tx,
        saleId,
        unsold.map((u) => u.id),
      );
      remaining -= unsold.length;
    }
  }

  if (remaining > 0) {
    const medicine = await tx.medicine.findUnique({
      where: { id: medicineId },
      select: { barcode: true },
    });
    const base = medicine?.barcode ?? `MED-${medicineId.toString()}`;
    await tx.medicineBarcode
      .createMany({
        data: Array.from({ length: remaining }, (_, i) => ({
          medicineId,
          barcode: `${base}-SOLD-${saleId.toString()}-${Date.now()}-${i}`,
          isPrimary: false,
          soldAt: now,
          saleId,
        })),
      })
      .catch(() => undefined);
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

  // Pieces consumed per medicine, and how many of those are already
  // covered by the stamped unit-label rows themselves.
  const perMedicine = new Map<
    string,
    { medicineId: bigint; pieces: number; covered: number; batchNo: string | null }
  >();
  for (const scan of scans) {
    const key = scan.medicineId.toString();
    const entry = perMedicine.get(key) ?? {
      medicineId: scan.medicineId,
      pieces: 0,
      covered: 0,
      batchNo: scan.batchNo,
    };
    entry.pieces += scan.quantityMultiplier;
    if (scan.recordId && scan.isUnitLabel) {
      entry.covered += 1;
    }
    perMedicine.set(key, entry);
  }
  for (const entry of perMedicine.values()) {
    await consumeUnitLabels(
      tx,
      saleId,
      entry.medicineId,
      entry.pieces - entry.covered,
      entry.batchNo,
      now,
    );
  }
}

/**
 * For quantity-based checkouts: consume unsold unit labels FIFO per
 * medicine. Any shortfall (legacy stock never labelled) is recorded as
 * already-sold labels so the viewer never drifts from quantity.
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
