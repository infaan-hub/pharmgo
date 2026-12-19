import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { normalizeRole } from "@/lib/auth/roles";
import type { CurrentUser } from "@/lib/auth/request";
import { parsePagination, pageEnvelope } from "@/lib/pagination";
import {
  canAccessMedicine,
  isPharmacyStaffRole,
} from "@/lib/pharmacy-access";

export class PrescriptionError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "PrescriptionError";
  }
}

type PrescriptionRow = Omit<
  Prisma.PrescriptionGetPayload<{
    include: {
      linkedMedicines: { select: { id: true; name: true } };
      user: { select: { fullName: true; username: true } };
    };
  }>,
  "imageData" | "image"
> & { imageData?: Uint8Array | null };

export function prescriptionDTO(p: PrescriptionRow) {
  const hasImage = Boolean(
    p.imageName ||
      p.imageContentType ||
      (p.imageData && p.imageData.length > 0),
  );
  return {
    id: p.id.toString(),
    pharmacy_id: p.pharmacyId?.toString() ?? null,
    patient_name: p.patientName,
    patient_phone: p.patientPhone,
    uploaded_by: p.userId.toString(),
    uploaded_by_name: p.user.fullName || p.user.username,
    image: null,
    file: p.file,
    image_available: hasImage,
    image_url: hasImage
      ? `/api/prescriptions/${p.id.toString()}/image?v=${p.updatedAt.getTime()}`
      : null,
    status: p.status,
    pharmacist_notes: p.pharmacistNotes,
    pharmacistNotes: p.pharmacistNotes,
    linked_medicines: p.linkedMedicines.map((m) => m.id.toString()),
    linked_medicine_names: p.linkedMedicines.map((m) => m.name),
    linkedMedicines: p.linkedMedicines.map((m) => ({
      id: m.id.toString(),
      name: m.name,
    })),
    created_at: p.createdAt.toISOString(),
    updated_at: p.updatedAt.toISOString(),
  };
}

const include = {
  linkedMedicines: { select: { id: true, name: true } },
  user: { select: { fullName: true, username: true } },
} satisfies Prisma.PrescriptionInclude;

function scopeWhere(user: CurrentUser): Prisma.PrescriptionWhereInput {
  const role = normalizeRole(user.role);
  if (role === "admin") return {};
  if (user.pharmacyId) return { pharmacyId: user.pharmacyId };
  return { userId: user.id };
}

export async function getPrescription(user: CurrentUser, id: bigint) {
  const row = await prisma.prescription.findFirst({
    where: { id, ...scopeWhere(user) },
    include,
    omit: { imageData: true, image: true },
  });
  if (!row) throw new PrescriptionError("Prescription not found.", 404);
  return prescriptionDTO(row);
}

export async function listPrescriptions(
  user: CurrentUser,
  query: { page?: string; page_size?: string; status?: string; pharmacy_id?: string },
  origin: string,
) {
  const pagination = parsePagination(query);
  const where: Prisma.PrescriptionWhereInput = { ...scopeWhere(user) };
  if (query.status === "pending" || query.status === "approved" || query.status === "rejected") {
    where.status = query.status;
  }
  if (
    query.pharmacy_id &&
    /^\d+$/.test(query.pharmacy_id) &&
    normalizeRole(user.role) === "admin"
  ) {
    where.pharmacyId = BigInt(query.pharmacy_id);
  }
  const [count, rows] = await Promise.all([
    prisma.prescription.count({ where }),
    prisma.prescription.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      include,
      omit: { imageData: true, image: true },
    }),
  ]);
  return pageEnvelope(
    rows.map(prescriptionDTO),
    count,
    pagination,
    origin,
    "/api/prescriptions",
  );
}

export interface CreatePrescriptionInput {
  file?: string | null;
  imageData?: Uint8Array | null;
  imageName?: string;
  imageContentType?: string;
  patientName?: string;
  patientPhone?: string;
  linkedMedicineIds?: string[];
}

export async function createPrescription(
  user: CurrentUser,
  input: CreatePrescriptionInput,
) {
  const linkedIds = (input.linkedMedicineIds ?? [])
    .filter((v) => /^\d+$/.test(v))
    .map((v) => BigInt(v));

  const row = await prisma.prescription.create({
    data: {
      userId: user.id,
      pharmacyId: user.pharmacyId,
      patientName: input.patientName?.trim() ?? "",
      patientPhone: input.patientPhone?.trim() ?? "",
      image: null,
      file: input.file ?? null,
      imageData: input.imageData ? Uint8Array.from(input.imageData) : null,
      imageName: input.imageName ?? "",
      imageContentType: input.imageContentType ?? "",
      status: "pending",
      ...(linkedIds.length > 0
        ? { linkedMedicines: { connect: linkedIds.map((id) => ({ id })) } }
        : {}),
    },
    include,
  });

  await recordAuditLog({
    actorId: user.id,
    action: "PRESCRIPTION_UPLOADED",
    entityType: "PRESCRIPTION",
    entityId: row.id.toString(),
    summary: `Prescription uploaded${input.patientName ? ` for ${input.patientName}` : ""} by ${user.fullName || user.username}.`,
  });

  return prescriptionDTO(row);
}

export interface CapturePosPrescriptionInput {
  linkedMedicineIds: string[];
  imageData?: Uint8Array | null;
  imageName?: string;
  imageContentType?: string;
  statement?: string;
  agreed?: boolean;
}

/**
 * POS prescription capture: dispensers/managers attach an approved
 * prescription on the spot — either a photo of the paper prescription or
 * a written statement they explicitly agree to — linked to the Rx
 * medicines in the scanned cart so checkout can proceed.
 */
export async function capturePosPrescription(
  user: CurrentUser,
  input: CapturePosPrescriptionInput,
) {
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "dispenser" && role !== "admin") {
    throw new PrescriptionError(
      "Dispenser, pharmacy manager, or administrator permission is required to capture a prescription.",
      403,
    );
  }
  if (isPharmacyStaffRole(role) && !user.pharmacyId) {
    throw new PrescriptionError(
      "Your account is not assigned to a pharmacy.",
      403,
    );
  }

  const rawIds = (input.linkedMedicineIds ?? [])
    .map((v) => String(v).trim())
    .filter((v) => v.length > 0);
  if (rawIds.length === 0) {
    throw new PrescriptionError(
      "At least one prescription medicine must be linked.",
      400,
    );
  }
  if (rawIds.some((v) => !/^\d+$/.test(v))) {
    throw new PrescriptionError("Invalid medicine reference.", 400);
  }
  const linkedIds = Array.from(new Set(rawIds)).map((v) => BigInt(v));

  const statement = (input.statement ?? "").trim().slice(0, 4000);
  const hasImage = Boolean(input.imageData && input.imageData.length > 0);
  if (!hasImage && !statement) {
    throw new PrescriptionError(
      "Capture a prescription photo or write a prescription statement.",
      400,
    );
  }
  if (statement && input.agreed !== true) {
    throw new PrescriptionError(
      "You must agree to the written prescription statement before continuing.",
      400,
    );
  }

  const medicines = await prisma.medicine.findMany({
    where: { id: { in: linkedIds } },
    select: {
      id: true,
      name: true,
      pharmacyId: true,
      requiresPrescription: true,
      isActive: true,
    },
  });
  if (medicines.length !== linkedIds.length) {
    throw new PrescriptionError("One or more medicines were not found.", 404);
  }
  for (const medicine of medicines) {
    if (
      isPharmacyStaffRole(role) &&
      !canAccessMedicine(user, medicine.pharmacyId)
    ) {
      throw new PrescriptionError(
        `"${medicine.name}" belongs to another pharmacy.`,
        403,
      );
    }
    if (!medicine.requiresPrescription) {
      throw new PrescriptionError(
        `"${medicine.name}" does not require a prescription.`,
        400,
      );
    }
    if (!medicine.isActive) {
      throw new PrescriptionError(`"${medicine.name}" is not active.`, 400);
    }
  }

  let pharmacyId: bigint | null = user.pharmacyId;
  if (!pharmacyId) {
    const distinct = new Set(
      medicines
        .map((medicine) => medicine.pharmacyId)
        .filter((id): id is bigint => id !== null),
    );
    if (distinct.size === 1) {
      pharmacyId = Array.from(distinct)[0] ?? null;
    }
  }

  const row = await prisma.prescription.create({
    data: {
      userId: user.id,
      pharmacyId,
      patientName: "",
      patientPhone: "",
      image: null,
      file: null,
      imageData: input.imageData ? Uint8Array.from(input.imageData) : null,
      imageName: input.imageName ?? "",
      imageContentType: input.imageContentType ?? "",
      status: "approved",
      pharmacistNotes: statement,
      linkedMedicines: { connect: linkedIds.map((id) => ({ id })) },
    },
    include,
  });

  await recordAuditLog({
    actorId: user.id,
    action: "PRESCRIPTION_CAPTURED",
    entityType: "PRESCRIPTION",
    entityId: row.id.toString(),
    summary: `Prescription #${row.id.toString()} captured at POS ${hasImage ? "from a photo" : "from a written statement"} by ${user.fullName || user.username}.`,
    metadata: {
      linked_medicine_ids: linkedIds.map((id) => id.toString()),
      source: hasImage ? "photo" : "statement",
    },
  });

  return prescriptionDTO(row);
}

async function decidePrescription(
  user: CurrentUser,
  id: bigint,
  status: "approved" | "rejected",
  pharmacistNotes: string,
  linkedMedicineIds?: string[],
) {
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "admin") {
    throw new PrescriptionError(
      status === "approved"
        ? "Only pharmacists can approve prescriptions."
        : "Only pharmacists can reject prescriptions.",
      403,
    );
  }

  const existing = await prisma.prescription.findUnique({
    where: { id },
    include: { linkedMedicines: { select: { id: true } } },
  });
  if (!existing) throw new PrescriptionError("Prescription not found.", 404);
  if (
    role === "manager" &&
    user.pharmacyId &&
    existing.pharmacyId &&
    existing.pharmacyId !== user.pharmacyId
  ) {
    throw new PrescriptionError("Prescription not found.", 404);
  }

  const linkedIds = (linkedMedicineIds ?? [])
    .filter((v) => /^\d+$/.test(v))
    .map((v) => BigInt(v));

  const row = await prisma.prescription.update({
    where: { id },
    include,
    data: {
      status,
      pharmacistNotes,
      ...(linkedMedicineIds !== undefined
        ? { linkedMedicines: { set: linkedIds.map((mid) => ({ id: mid })) } }
        : {}),
    },
  });

  await Promise.all([
    recordAuditLog({
      actorId: user.id,
      action: status === "approved" ? "PRESCRIPTION_APPROVED" : "PRESCRIPTION_REJECTED",
      entityType: "PRESCRIPTION",
      entityId: id.toString(),
      summary: `Prescription #${id.toString()} ${status} by ${user.fullName || user.username}.`,
    }),
    existing.userId !== user.id
      ? createNotification({
          recipientId: existing.userId,
          pharmacyId: existing.pharmacyId,
          type:
            status === "approved"
              ? "PRESCRIPTION_APPROVED"
              : "PRESCRIPTION_REJECTED",
          severity: status === "approved" ? "success" : "warning",
          title: `Prescription ${status}`,
          body: `Prescription #${id.toString()} was ${status} by ${user.fullName || user.username}${
            pharmacistNotes ? `: ${pharmacistNotes}` : ""
          }`,
          linkPath: "/prescriptions",
          entityType: "PRESCRIPTION",
          entityId: id.toString(),
          dedupeKey: `PRESCRIPTION_${status.toUpperCase()}:${id.toString()}:${existing.userId.toString()}`,
        }).catch(() => undefined)
      : Promise.resolve(),
  ]);

  return prescriptionDTO(row);
}

export async function approvePrescription(
  user: CurrentUser,
  id: bigint,
  pharmacistNotes = "",
  linkedMedicineIds?: string[],
) {
  return decidePrescription(user, id, "approved", pharmacistNotes, linkedMedicineIds);
}

export async function rejectPrescription(
  user: CurrentUser,
  id: bigint,
  pharmacistNotes = "",
  linkedMedicineIds?: string[],
) {
  return decidePrescription(user, id, "rejected", pharmacistNotes, linkedMedicineIds);
}

export async function deletePrescription(user: CurrentUser, id: bigint) {
  const role = normalizeRole(user.role);
  if (role !== "admin" && role !== "manager") {
    throw new PrescriptionError(
      "Only a pharmacy manager or administrator can delete prescriptions.",
      403,
    );
  }

  const existing = await prisma.prescription.findUnique({
    where: { id },
    select: { id: true, userId: true, pharmacyId: true, patientName: true },
  });
  // DELETE is idempotent: a prescription that is already gone is treated as
  // deleted so stale pages and retries do not surface a 404.
  if (!existing) return { deleted: false };

  const canDelete =
    role === "admin" ||
    (user.pharmacyId !== null && existing.pharmacyId === user.pharmacyId) ||
    existing.userId === user.id;
  if (!canDelete) throw new PrescriptionError("Prescription not found.", 404);

  const result = await prisma.prescription.deleteMany({ where: { id } });
  if (result.count === 0) return { deleted: false };

  await recordAuditLog({
    actorId: user.id,
    action: "PRESCRIPTION_DELETED",
    entityType: "PRESCRIPTION",
    entityId: id.toString(),
    summary: `Prescription #${id.toString()}${existing.patientName ? ` for ${existing.patientName}` : ""} permanently deleted by ${user.fullName || user.username}.`,
  });

  return { deleted: true };
}
