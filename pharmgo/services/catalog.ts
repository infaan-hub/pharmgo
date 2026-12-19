import { prisma } from "@/lib/db";
import { badRequest, notFound } from "@/lib/http";
import { parsePagination, pageEnvelope } from "@/lib/pagination";
import {
  canAccessMedicine,
  canManageCategory,
  categoryListWhere,
  isPharmacyStaffRole,
  medicineScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";
import { Prisma } from "@prisma/client";

const MEDICINE_RELATIONS = {
  category: { select: { id: true, name: true } },
  pharmacy: { select: { name: true } },
} satisfies Prisma.MedicineInclude;

export class CatalogError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "CatalogError";
  }
}

type MedicineRow = Omit<
  Prisma.MedicineGetPayload<Prisma.MedicineDefaultArgs>,
  "imageData"
> & {
  imageData?: Uint8Array | null;
  category?: { id: bigint; name: string } | null;
  pharmacy?: { name: string } | null;
};

export function medicineDTO(m: MedicineRow) {
  const hasImage = Boolean(
    (m.imageData && m.imageData.length > 0) ||
      m.imageName ||
      m.imageContentType ||
      m.image,
  );
  return {
    id: m.id.toString(),
    name: m.name,
    slug: m.slug,
    brand: m.brand,
    generic_name: m.genericName ?? null,
    strength: m.strength,
    unit_of_measure: m.unitOfMeasure ?? "each",
    description: m.description,
    dosage_options: m.dosageOptions ?? {},
    price: String(m.price),
    cost_price: String(m.costPrice),
    stock: m.quantity,
    quantity: m.quantity,
    package_size: m.packageSize,
    package_price: m.packagePrice != null ? String(m.packagePrice) : null,
    package_cost: m.packageCost != null ? String(m.packageCost) : null,
    batch_no: m.batchNo,
    expiry_date: m.expiryDate?.toISOString() ?? null,
    barcode: m.barcode,
    barcode_label_size: m.barcodeLabelSize,
    requires_prescription: m.requiresPrescription,
    image: m.image,
    image_available: hasImage,
    image_url: hasImage
      ? `/api/medicines/${m.id.toString()}/image?v=${m.updatedAt.getTime()}`
      : m.image,
    category_id: m.categoryId?.toString() ?? null,
    category_name: m.category?.name ?? null,
    category: m.category
      ? { id: m.category.id.toString(), name: m.category.name }
      : null,
    pharmacy_id: m.pharmacyId?.toString() ?? null,
    pharmacy_name: m.pharmacy?.name ?? null,
    is_active: m.isActive,
    in_stock: m.quantity > 0,
    created_at: m.createdAt.toISOString(),
    updated_at: m.updatedAt.toISOString(),
  };
}

export function categoryDTO(c: {
  id: bigint;
  name: string;
  description: string;
  pharmacyId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: { medicines: number };
}) {
  return {
    id: c.id.toString(),
    name: c.name,
    description: c.description,
    pharmacy_id: c.pharmacyId?.toString() ?? null,
    medicine_count: c._count?.medicines,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt.toISOString(),
  };
}

const ORDERABLE_FIELDS = new Set([
  "name",
  "price",
  "quantity",
  "created_at",
  "expiry_date",
]);
const FIELD_MAP: Record<string, string> = {
  name: "name",
  price: "price",
  quantity: "quantity",
  created_at: "createdAt",
  expiry_date: "expiryDate",
};

export interface MedicineQuery {
  page?: string;
  page_size?: string;
  category?: string;
  pharmacy_id?: string;
  requires_prescription?: string;
  search?: string;
  ordering?: string;
  includeInactive?: boolean;
  expired?: boolean;
}

export async function listMedicines(
  user: CurrentUser,
  query: MedicineQuery,
  origin: string,
) {
  const pagination = parsePagination(query);
  const requestedPharmacyId =
    query.pharmacy_id && /^\d+$/.test(query.pharmacy_id)
      ? BigInt(query.pharmacy_id)
      : null;

  const where: Prisma.MedicineWhereInput = {
    ...medicineScopeWhere(user, requestedPharmacyId),
  };
  if (!query.includeInactive) where.isActive = true;
  if (query.expired) where.expiryDate = { lte: new Date() };
  if (query.category && /^\d+$/.test(query.category)) {
    where.categoryId = BigInt(query.category);
  }
  if (query.requires_prescription !== undefined && query.requires_prescription !== "") {
    where.requiresPrescription = ["true", "1", "True"].includes(
      query.requires_prescription,
    );
  }
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { description: { contains: query.search, mode: "insensitive" } },
      { brand: { contains: query.search, mode: "insensitive" } },
      { genericName: { contains: query.search, mode: "insensitive" } },
      { barcode: { contains: query.search, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.MedicineOrderByWithRelationInput[] = [];
  if (query.ordering) {
    const desc = query.ordering.startsWith("-");
    const field = desc ? query.ordering.slice(1) : query.ordering;
    if (ORDERABLE_FIELDS.has(field)) {
      orderBy.push({
        [FIELD_MAP[field] as string]: desc ? "desc" : "asc",
      } as Prisma.MedicineOrderByWithRelationInput);
    }
  }
  if (orderBy.length === 0) orderBy.push({ name: "asc" });

  const [count, rows] = await Promise.all([
    prisma.medicine.count({ where }),
    prisma.medicine.findMany({
      where,
      orderBy,
      skip: pagination.skip,
      take: pagination.pageSize,
      include: MEDICINE_RELATIONS,
      omit: { imageData: true },
    }),
  ]);

  return pageEnvelope(
    rows.map(medicineDTO),
    count,
    pagination,
    origin,
    "/api/medicines",
    {
      category: query.category || undefined,
      pharmacy_id: query.pharmacy_id || undefined,
      requires_prescription: query.requires_prescription || undefined,
      search: query.search || undefined,
      ordering: query.ordering || undefined,
      include_inactive: query.includeInactive ? "true" : undefined,
      expired: query.expired ? "true" : undefined,
    },
  );
}

export async function getMedicine(user: CurrentUser, id: bigint) {
  const [row, barcodes] = await Promise.all([
    prisma.medicine.findUnique({
      where: { id },
      include: MEDICINE_RELATIONS,
      omit: { imageData: true },
    }),
    prisma.medicineBarcode
      .findMany({
        where: { medicineId: id, soldAt: null },
        select: {
          id: true,
          barcode: true,
          unitId: true,
          quantityMultiplier: true,
          isPrimary: true,
          batchNo: true,
          expiryDate: true,
        },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      })
      .catch(() => [] as {
        id: string; barcode: string; unitId: string | null;
        quantityMultiplier: Prisma.Decimal; isPrimary: boolean;
        batchNo: string | null; expiryDate: Date | null;
      }[]),
  ]);
  if (!row || !canAccessMedicine(user, row.pharmacyId)) {
    throw new CatalogError("Medicine not found.", 404);
  }
  return {
    ...medicineDTO(row),
    images: [],
    barcodes: barcodes.map((b) => ({
      id: b.id,
      barcode: b.barcode,
      unit_id: b.unitId,
      quantity_multiplier: Number(b.quantityMultiplier),
      is_primary: b.isPrimary,
      batch_no: b.batchNo,
      expiry_date: b.expiryDate?.toISOString() ?? null,
    })),
  };
}

export async function listCategories(
  user: CurrentUser,
  exactPharmacyId?: bigint | null,
) {
  const rows = await prisma.category.findMany({
    where: categoryListWhere(user, exactPharmacyId),
    orderBy: { name: "asc" },
    include: { _count: { select: { medicines: true } } },
  });
  return rows.map(categoryDTO);
}

export async function createCategory(
  user: CurrentUser,
  input: { name: string; description?: string; pharmacy_id?: string },
) {
  let pharmacyId: bigint | null = null;
  if (isPharmacyStaffRole(user.role)) {
    pharmacyId = user.pharmacyId;
    if (!pharmacyId) {
      throw new CatalogError(
        "Pharmacy staff must be assigned to a pharmacy to create categories.",
        400,
      );
    }
  } else if (input.pharmacy_id && /^\d+$/.test(input.pharmacy_id)) {
    pharmacyId = BigInt(input.pharmacy_id);
  }
  const row = await prisma.category.create({
    data: {
      name: input.name.trim(),
      description: input.description?.trim() ?? "",
      pharmacyId,
    },
  });
  return categoryDTO(row);
}

export async function updateCategory(
  user: CurrentUser,
  id: bigint,
  input: { name?: string; description?: string },
) {
  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing || !canManageCategory(user, existing.pharmacyId)) {
    throw new CatalogError("Category not found.", 404);
  }
  const row = await prisma.category.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description.trim() }
        : {}),
    },
  });
  return categoryDTO(row);
}

export async function deleteCategory(user: CurrentUser, id: bigint) {
  const existing = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { medicines: true } } },
  });
  if (!existing || !canManageCategory(user, existing.pharmacyId)) {
    throw new CatalogError("Category not found.", 404);
  }
  const medicines = existing._count.medicines;
  if (medicines > 0) {
    throw new CatalogError(
      `Category has medicines (${medicines}). Reassign or delete them first.`,
      400,
    );
  }
  await prisma.category.delete({ where: { id } });
}

/** Guard used by routes that operate on a single medicine row. */
export async function requireAccessibleMedicine(
  user: CurrentUser,
  id: bigint,
) {
  const row = await prisma.medicine.findUnique({
    where: { id },
    include: MEDICINE_RELATIONS,
    omit: { imageData: true },
  });
  if (!row || !canAccessMedicine(user, row.pharmacyId)) {
    throw new CatalogError("Medicine not found.", 404);
  }
  return row;
}

export { badRequest, notFound };
