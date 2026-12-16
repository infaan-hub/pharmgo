// POST/DELETE /api/admin/pharmacies/[id]/image — pharmacy photo (admin).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { parseUploadedImage } from "@/lib/media";
import { serializePharmacy } from "@/services/pharmacy.service";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const pharmacyId = parseId(id);
    if (!pharmacyId) return json({ detail: "Pharmacy not found." }, { status: 404 });
    const image = await parseUploadedImage(request);
    const row = await prisma.pharmacy.update({
      where: { id: pharmacyId },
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
      summary: `Photo updated for pharmacy "${row.name}" by ${guard.user.fullName || guard.user.username}.`,
      metadata: { image_name: image.name, content_type: image.contentType },
    });
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const pharmacyId = parseId(id);
    if (!pharmacyId) return json({ detail: "Pharmacy not found." }, { status: 404 });
    const row = await prisma.pharmacy.update({
      where: { id: pharmacyId },
      data: { imageData: null, imageName: "", imageContentType: "" },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_IMAGE_REMOVED",
      entityType: "PHARMACY",
      entityId: row.id.toString(),
      summary: `Photo removed from pharmacy "${row.name}" by ${guard.user.fullName || guard.user.username}.`,
    });
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
