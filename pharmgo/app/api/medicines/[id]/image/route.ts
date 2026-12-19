// GET/POST/DELETE /api/medicines/[id]/image — medicine photo (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorerForMedia, requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse, parseUploadedImage } from "@/lib/media";
import {
  createImageETag,
  imageNotModifiedResponse,
  PRIVATE_IMAGE_CACHE_CONTROL,
  PRIVATE_IMAGE_VARY,
} from "@/lib/image-cache";
import { recordAuditLog } from "@/lib/audit";
import { CatalogError, medicineDTO, requireAccessibleMedicine } from "@/services/catalog";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireExplorerForMedia(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    const medicine = await requireAccessibleMedicine(guard.user, medicineId);
    if (!medicine.imageName && !medicine.imageContentType)
      return json({ detail: "No medicine image." }, { status: 404 });
    const contentType = medicine.imageContentType || "application/octet-stream";
    const etag = createImageETag(
      medicine.id.toString(),
      medicine.updatedAt,
      contentType,
    );
    const notModified = imageNotModifiedResponse(
      request,
      etag,
      PRIVATE_IMAGE_CACHE_CONTROL,
      PRIVATE_IMAGE_VARY,
    );
    if (notModified) return notModified;

    const image = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { imageData: true },
    });
    if (!image?.imageData)
      return json({ detail: "No medicine image." }, { status: 404 });
    const response = imageResponse(
      image.imageData,
      contentType,
      PRIVATE_IMAGE_CACHE_CONTROL,
    );
    response.headers.set("ETag", etag);
    response.headers.set("Vary", PRIVATE_IMAGE_VARY);
    return response;
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    await requireAccessibleMedicine(guard.user, medicineId);
    const image = await parseUploadedImage(request);
    const row = await prisma.medicine.update({
      where: { id: medicineId },
      data: {
        imageData: image.data,
        imageName: image.name,
        imageContentType: image.contentType,
      },
      include: {
        category: { select: { id: true, name: true } },
        pharmacy: { select: { name: true } },
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "MEDICINE_IMAGE_UPDATED",
      entityType: "MEDICINE",
      entityId: medicineId.toString(),
      summary: `Photo updated for medicine "${row.name}" by ${guard.user.fullName || guard.user.username}.`,
      metadata: { image_name: image.name, content_type: image.contentType },
    });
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
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    await requireAccessibleMedicine(guard.user, medicineId);
    const row = await prisma.medicine.update({
      where: { id: medicineId },
      data: { imageData: null, imageName: "", imageContentType: "" },
      include: {
        category: { select: { id: true, name: true } },
        pharmacy: { select: { name: true } },
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "MEDICINE_IMAGE_REMOVED",
      entityType: "MEDICINE",
      entityId: medicineId.toString(),
      summary: `Photo removed from medicine "${row.name}" by ${guard.user.fullName || guard.user.username}.`,
    });
    return json(medicineDTO(row));
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
