// GET /api/prescriptions/[id]/image — prescription scan (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManagerForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse } from "@/lib/media";
import {
  createImageETag,
  imageNotModifiedResponse,
  SENSITIVE_IMAGE_CACHE_CONTROL,
  PRIVATE_IMAGE_VARY,
} from "@/lib/image-cache";
import { normalizeRole } from "@/lib/auth/roles";
import { withRls } from "@/lib/rls";

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManagerForMedia(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id))
      return json({ detail: "Prescription not found." }, { status: 404 });
    const row = await prisma.prescription.findUnique({
      where: { id: BigInt(id) },
      select: {
        id: true,
        updatedAt: true,
        imageName: true,
        imageContentType: true,
        pharmacyId: true,
        userId: true,
      },
    });
    if (!row) return json({ detail: "Prescription not found." }, { status: 404 });
    if (
      normalizeRole(guard.user.role) !== "admin" &&
      (guard.user.pharmacyId
        ? row.pharmacyId !== guard.user.pharmacyId
        : row.userId !== guard.user.id)
    ) {
      return json({ detail: "Prescription not found." }, { status: 404 });
    }
    if (!row.imageName && !row.imageContentType) {
      return json({ detail: "No prescription image." }, { status: 404 });
    }
    const contentType = row.imageContentType || "application/octet-stream";
    const etag = createImageETag(
      row.id.toString(),
      row.updatedAt,
      contentType,
    );
    const notModified = imageNotModifiedResponse(
      request,
      etag,
      SENSITIVE_IMAGE_CACHE_CONTROL,
      PRIVATE_IMAGE_VARY,
    );
    if (notModified) return notModified;

    const image = await prisma.prescription.findUnique({
      where: { id: row.id },
      select: { imageData: true },
    });
    if (!image?.imageData) {
      return json({ detail: "No prescription image." }, { status: 404 });
    }
    const response = imageResponse(
      image.imageData,
      contentType,
      SENSITIVE_IMAGE_CACHE_CONTROL,
    );
    response.headers.set("ETag", etag);
    response.headers.set("Vary", PRIVATE_IMAGE_VARY);
    return response;
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
