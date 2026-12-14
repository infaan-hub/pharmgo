// POST/DELETE /api/pharmacies/me/image — own pharmacy photo (manager).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireStaff } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { notifyAdmins } from "@/lib/notifications";
import { parseUploadedImage } from "@/lib/media";
import { serializePharmacy } from "@/services/pharmacy.service";
import { normalizeRole } from "@/lib/auth/roles";
import { withRls } from "@/lib/rls";

async function guardManager(request: NextRequest) {
  const guard = await requireStaff(request);
  if (!guard.ok) return { guard };
  if (normalizeRole(guard.user.role) !== "manager") {
    return {
      guard: {
        ...guard,
        ok: false as const,
        response: json(
          { detail: "Only the pharmacy manager can change the pharmacy photo." },
          { status: 403 },
        ),
      },
    };
  }
  return { guard };
}

async function handlePOST(request: NextRequest) {
  try {
    const { guard } = await guardManager(request);
    if (!guard.ok) return guard.response;
    if (!guard.user.pharmacyId) {
      return json({ detail: "Not assigned to a pharmacy." }, { status: 404 });
    }
    const image = await parseUploadedImage(request);
    const row = await prisma.pharmacy.update({
      where: { id: guard.user.pharmacyId },
      data: {
        imageData: image.data,
        imageName: image.name,
        imageContentType: image.contentType,
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_IMAGE_UPDATED",
      entityType: "PHARMACY",
      entityId: row.id.toString(),
      summary: `Pharmacy photo updated by ${guard.user.fullName || guard.user.username}.`,
    });
    await notifyAdmins({
      type: "PHARMACY_IMAGE_UPDATED",
      severity: "info",
      title: "Pharmacy photo updated",
      body: `"${row.name}" photo was updated by ${guard.user.fullName || guard.user.username}.`,
      linkPath: `/pharmacies/${row.id.toString()}`,
      entityType: "PHARMACY",
      entityId: row.id.toString(),
    }).catch(() => undefined);
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(request: NextRequest) {
  try {
    const { guard } = await guardManager(request);
    if (!guard.ok) return guard.response;
    if (!guard.user.pharmacyId) {
      return json({ detail: "Not assigned to a pharmacy." }, { status: 404 });
    }
    const row = await prisma.pharmacy.update({
      where: { id: guard.user.pharmacyId },
      data: { imageData: null, imageName: "", imageContentType: "" },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_IMAGE_REMOVED",
      entityType: "PHARMACY",
      entityId: row.id.toString(),
      summary: `Pharmacy photo removed by ${guard.user.fullName || guard.user.username}.`,
    });
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
