// Barcode service: resolve, list, create, and remove Code 128 labels.
//
// `Medicine.barcode` remains the primary scan code for backwards
// compatibility. `MedicineBarcode` adds per-unit and pack labels
// (a strip of 10, a carton, a shelf label, ...), each with its own
// sold/batch/expiry state.

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isValidCode128, normalizeBarcode } from "@/lib/barcodes";

export type BarcodeSource = "medicine_barcodes" | "medicine";

export interface BarcodeLookupResult {
  barcode: string;
  barcodeType: string;
  source: BarcodeSource;
  packaging: {
    unitId: string;
    quantityMultiplier: number;
    isPrimary: boolean;
  };
  medicine: {
    id: string;
    name: string;
    slug: string;
    unitOfMeasure: string;
    packageSize: number | null;
    category: { id: string; name: string } | null;
    unitPrice: string;
    price: string;
    stock: number;
    isActive: boolean;
    requiresPrescription: boolean;
  };
  price: string;
  stock: number;
  availableUnits: number;
  inStock: boolean;
  /** True when this exact stock-unit label was already sold. */
  isSold: boolean;
  batchNo: string | null;
  expiryDate: string | null;
}

export class BarcodeError extends Error {
  constructor(
    message: string,
    public code: "not_found" | "conflict" | "unavailable" | "bad_request",
  ) {
    super(message);
    this.name = "BarcodeError";
  }
}

export function isMissingBarcodeTable(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function toUnitId(unitId: string | null | undefined): string {
  return unitId?.trim() || "each";
}

const medicineSelect = {
  id: true,
  name: true,
  slug: true,
  unitOfMeasure: true,
  packageSize: true,
  price: true,
  quantity: true,
  barcode: true,
  isActive: true,
  requiresPrescription: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.MedicineSelect;

type MedicineWithCategory = Prisma.MedicineGetPayload<{
  select: typeof medicineSelect;
}>;

function toLookupResult(args: {
  barcode: string;
  barcodeType: string;
  source: BarcodeSource;
  unitId: string | null;
  quantityMultiplier: number;
  isPrimary: boolean;
  isSold: boolean;
  batchNo: string | null;
  expiryDate: Date | null;
  medicine: MedicineWithCategory;
  availableUnits: number;
}): BarcodeLookupResult {
  const multiplier = args.quantityMultiplier;
  const unitPrice = Number(args.medicine.price);
  const linePrice = unitPrice * multiplier;
  return {
    barcode: args.barcode,
    barcodeType: args.barcodeType,
    source: args.source,
    packaging: {
      unitId: toUnitId(args.unitId),
      quantityMultiplier: multiplier,
      isPrimary: args.isPrimary,
    },
    medicine: {
      id: args.medicine.id.toString(),
      name: args.medicine.name,
      slug: args.medicine.slug,
      unitOfMeasure: args.medicine.unitOfMeasure ?? "each",
      packageSize: args.medicine.packageSize ?? null,
      category: args.medicine.category
        ? {
            id: args.medicine.category.id.toString(),
            name: args.medicine.category.name,
          }
        : null,
      unitPrice: String(unitPrice),
      price: String(linePrice),
      stock: args.medicine.quantity,
      isActive: args.medicine.isActive,
      requiresPrescription: args.medicine.requiresPrescription,
    },
    price: String(linePrice),
    stock: args.medicine.quantity,
    availableUnits: args.availableUnits,
    inStock: args.availableUnits > 0,
    isSold: args.isSold,
    batchNo: args.batchNo,
    expiryDate: args.expiryDate?.toISOString() ?? null,
  };
}

async function countAvailableUnits(medicineId: bigint): Promise<number> {
  try {
    return await prisma.medicineBarcode.count({
      where: {
        medicineId,
        soldAt: null,
        isPrimary: false,
        quantityMultiplier: 1,
        batchNo: { not: "" },
        expiryDate: { gt: new Date() },
      },
    });
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
    return 0;
  }
}

/** Resolve a scanned barcode to a sellable medicine line. */
export async function resolveBarcode(
  rawBarcode: string,
): Promise<BarcodeLookupResult | null> {
  const barcode = normalizeBarcode(rawBarcode);
  if (!barcode) return null;

  // 1) Per-unit / pack label rows (current or legacy printed code).
  try {
    const row = await prisma.medicineBarcode.findFirst({
      where: { OR: [{ barcode }, { legacyBarcode: barcode }] },
      include: { medicine: { select: medicineSelect } },
    });
    if (row) {
      const availableUnits = row.soldAt
        ? 0
        : Math.min(row.medicine.quantity, await countAvailableUnits(row.medicineId));
      return toLookupResult({
        barcode: row.barcode,
        barcodeType: row.barcodeType,
        source: "medicine_barcodes",
        unitId: row.unitId,
        quantityMultiplier: Number(row.quantityMultiplier),
        isPrimary: row.isPrimary,
        isSold: row.soldAt !== null,
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        medicine: row.medicine,
        availableUnits,
      });
    }
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
  }

  // 2) Primary catalogue code on the medicine itself.
  const medicine = await prisma.medicine.findUnique({
    where: { barcode },
    select: medicineSelect,
  });
  if (!medicine) return null;
  return toLookupResult({
    barcode: medicine.barcode,
    barcodeType: "code128",
    source: "medicine",
    unitId: "each",
    quantityMultiplier: 1,
    isPrimary: true,
    isSold: false,
    batchNo: null,
    expiryDate: null,
    medicine,
    availableUnits: Math.min(medicine.quantity, await countAvailableUnits(medicine.id)),
  });
}

const barcodeSelect = {
  id: true,
  medicineId: true,
  barcode: true,
  legacyBarcode: true,
  barcodeType: true,
  unitId: true,
  quantityMultiplier: true,
  isPrimary: true,
  batchNo: true,
  expiryDate: true,
  soldAt: true,
  saleId: true,
  createdAt: true,
} satisfies Prisma.MedicineBarcodeSelect;

export async function listMedicineBarcodes(medicineId: bigint) {
  try {
    // The medicine detail barcode view is a list of sellable piece labels:
    // omit pack/catalogue labels, sold labels, and expired stock.
    return await prisma.medicineBarcode.findMany({
      where: {
        medicineId,
        soldAt: null,
        isPrimary: false,
        quantityMultiplier: 1,
        batchNo: { not: "" },
        expiryDate: { gt: new Date() },
      },
      select: barcodeSelect,
      orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
    });
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
    return [];
  }
}

/**
 * Allocate compact printed codes for per-unit labels.
 *
 * The sequence starts at 900000000001, so every code is 12 digits and
 * stays within roughly 101 Code 128 modules — about 0.27mm per module
 * even on a 30x20mm card. The database sequence keeps concurrent
 * terminals unique without a read-modify-write loop.
 */
export async function generateUnitBarcodes(
  count: number,
  client: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<string[]> {
  if (count <= 0) return [];
  const rows = await client.$queryRaw<Array<{ value: string }>>`
    SELECT nextval('pharmgo_unit_barcode_seq')::text AS value
    FROM generate_series(1, ${count})
  `;
  return rows.map((row) => row.value);
}

/**
 * Generate any missing per-unit stock labels so unsold unit labels match
 * the medicine quantity. Stock can also increase through adjustments and
 * barcode stock movements, which historically did not create labels —
 * this reconciles that drift (e.g. legacy medicines) idempotently. The
 * medicine row is locked so concurrent calls cannot double-generate.
 */
export async function ensureUnsoldUnitBarcodes(
  medicineId: bigint,
  options: { batchNo?: string | null; expiryDate?: Date | null } = {},
): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: bigint }>>`
        SELECT id FROM pharmgo_medicine WHERE id = ${medicineId} FOR UPDATE
      `;

      const medicine = await tx.medicine.findUnique({
        where: { id: medicineId },
        select: { barcode: true, quantity: true, batchNo: true, expiryDate: true },
      });
      if (!medicine || medicine.quantity <= 0 || !medicine.barcode) return;

      if (medicine.batchNo && medicine.expiryDate) {
        await tx.medicineBarcode.updateMany({
          where: {
            medicineId,
            isPrimary: false,
            quantityMultiplier: 1,
            soldAt: null,
            batchNo: null,
            expiryDate: null,
          },
          data: { batchNo: medicine.batchNo, expiryDate: medicine.expiryDate },
        });
      }

      const existing = await tx.medicineBarcode.count({
        where: {
          medicineId,
          isPrimary: false,
          quantityMultiplier: 1,
          soldAt: null,
        },
      });
      const missing = medicine.quantity - existing;
      if (missing <= 0) return;

      let barcodes: string[];
      try {
        barcodes = await generateUnitBarcodes(missing, tx);
      } catch {
        barcodes = Array.from(
          { length: missing },
          (_, index) =>
            `${medicine.barcode}-${randomUUID().slice(0, 8).toUpperCase()}-${existing + index + 1}`,
        );
      }

      await tx.medicineBarcode.createMany({
        data: barcodes.map((barcode) => ({
          medicineId,
          barcode,
          isPrimary: false,
          batchNo: options.batchNo ?? medicine.batchNo,
          expiryDate: options.expiryDate ?? medicine.expiryDate,
        })),
      });
    });
  } catch (error) {
    if (!isMissingBarcodeTable(error)) throw error;
    // Database without the label table: nothing to reconcile.
  }
}

/** List all active medicine + pack labels for the bulk label print studio.
 *  When `pharmacyId` is given, only that pharmacy's own medicines are
 *  listed. Callers resolve the effective scope server-side. */
export async function listAllBarcodes(pharmacyId?: bigint) {
  const medicines = await prisma.medicine.findMany({
    where: {
      isActive: true,
      ...(pharmacyId ? { pharmacyId } : {}),
    },
    select: {
      id: true,
      name: true,
      barcode: true,
      barcodeLabelSize: true,
      price: true,
      quantity: true,
      batchNo: true,
      expiryDate: true,
      category: { select: { id: true, name: true } },
      pharmacy: {
        select: {
          id: true,
          name: true,
          location: true,
          imageName: true,
          imageContentType: true,
          updatedAt: true,
        },
      },
      barcodes: {
        where: { soldAt: null },
        select: barcodeSelect,
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
      },
    },
    orderBy: { name: "asc" },
  });

  return medicines.map((m) => {
    const earliestUnsoldExpiry =
      m.barcodes.find((b) => b.expiryDate)?.expiryDate ?? null;
    const expiryDate = m.expiryDate ?? earliestUnsoldExpiry;
    const hasPharmacyImage = Boolean(
      m.pharmacy &&
        (m.pharmacy.imageName || m.pharmacy.imageContentType),
    );

    return {
      id: m.id.toString(),
      name: m.name,
      barcode: m.barcode,
      barcodeLabelSize: m.barcodeLabelSize,
      price: String(m.price),
      stock: m.quantity,
      batchNo: m.batchNo,
      expiryDate: expiryDate?.toISOString() ?? null,
      category: m.category
        ? { id: m.category.id.toString(), name: m.category.name }
        : null,
      pharmacy: m.pharmacy
        ? {
            id: m.pharmacy.id.toString(),
            name: m.pharmacy.name,
            location: m.pharmacy.location,
            imageUrl: hasPharmacyImage
              ? `/api/pharmacies/${m.pharmacy.id.toString()}/image?v=${m.pharmacy.updatedAt.getTime()}`
              : null,
          }
        : null,
      barcodes: m.barcodes.map((b) => ({
        id: b.id,
        barcode: b.barcode,
        unitId: b.unitId,
        quantityMultiplier: Number(b.quantityMultiplier),
        isPrimary: b.isPrimary,
        batchNo: b.batchNo,
        expiryDate: b.expiryDate?.toISOString() ?? null,
      })),
    };
  });
}

export interface CreateMedicineBarcodeInput {
  medicineId: bigint;
  barcode?: string;
  unitId?: string;
  quantityMultiplier?: number;
  isPrimary?: boolean;
  batchNo?: string | null;
  expiryDate?: Date | null;
}

export async function createMedicineBarcode(
  input: CreateMedicineBarcodeInput,
) {
  const medicine = await prisma.medicine.findUnique({
    where: { id: input.medicineId },
    select: { id: true, barcode: true },
  });
  if (!medicine) throw new BarcodeError("Medicine not found.", "not_found");

  let barcode = normalizeBarcode(input.barcode ?? "");
  if (barcode) {
    if (!isValidCode128(barcode)) {
      throw new BarcodeError(
        "Barcode must be printable Code 128 text (max 80 characters).",
        "bad_request",
      );
    }
    const clash = await prisma.medicineBarcode
      .findFirst({
        where: { OR: [{ barcode }, { legacyBarcode: barcode }] },
        select: { id: true },
      })
      .catch(() => null);
    if (clash) {
      throw new BarcodeError(
        "That barcode is already in use by another label.",
        "conflict",
      );
    }
    const primaryClash = await prisma.medicine.findUnique({
      where: { barcode },
      select: { id: true },
    });
    if (primaryClash && primaryClash.id !== input.medicineId) {
      throw new BarcodeError(
        "That barcode is already in use by another medicine.",
        "conflict",
      );
    }
  } else {
    try {
      const [generated] = await generateUnitBarcodes(1);
      barcode = generated ?? "";
    } catch {
      barcode = `${medicine.barcode}-${randomUUID().slice(0, 8).toUpperCase()}`;
    }
    if (!barcode) {
      barcode = `${medicine.barcode}-${randomUUID().slice(0, 8).toUpperCase()}`;
    }
  }

  const multiplier = input.quantityMultiplier ?? 1;
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new BarcodeError("Quantity multiplier must be greater than 0.", "bad_request");
  }

  try {
    return await prisma.medicineBarcode.create({
      data: {
        medicineId: input.medicineId,
        barcode,
        unitId: input.unitId?.trim() || null,
        quantityMultiplier: new Prisma.Decimal(multiplier),
        isPrimary: input.isPrimary ?? false,
        batchNo: input.batchNo ?? null,
        expiryDate: input.expiryDate ?? null,
      },
      select: barcodeSelect,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new BarcodeError(
        "That barcode is already in use by another label.",
        "conflict",
      );
    }
    throw error;
  }
}

export async function deleteMedicineBarcode(id: string): Promise<void> {
  const row = await prisma.medicineBarcode.findUnique({
    where: { id },
    select: { id: true, soldAt: true },
  });
  if (!row) throw new BarcodeError("Barcode label not found.", "not_found");
  if (row.soldAt) {
    throw new BarcodeError(
      "This label was already sold and cannot be deleted.",
      "conflict",
    );
  }
  await prisma.medicineBarcode.delete({ where: { id } });
}
