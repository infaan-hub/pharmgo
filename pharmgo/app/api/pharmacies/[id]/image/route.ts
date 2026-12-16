// GET /api/pharmacies/[id]/image — pharmacy photo (DB bytes, public).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { imageResponse } from "@/lib/media";
import { routeError } from "@/lib/route-error";
import {
  createImageETag,
  imageNotModifiedResponse,
  PUBLIC_IMAGE_CACHE_CONTROL,
} from "@/lib/image-cache";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    if (!/^\d+$/.test(id)) {
      return json({ detail: "Pharmacy not found." }, { status: 404 });
    }
    const pharmacyId = BigInt(id);
    const pharmacy = await prisma.pharmacy.findUnique({
      where: { id: pharmacyId },
      select: {
        id: true,
        updatedAt: true,
        imageName: true,
        imageContentType: true,
      },
    });
    if (!pharmacy) return json({ detail: "Pharmacy not found." }, { status: 404 });
    if (!pharmacy.imageName && !pharmacy.imageContentType) {
      return json({ detail: "No pharmacy image." }, { status: 404 });
    }
    const contentType = pharmacy.imageContentType || "application/octet-stream";
    const etag = createImageETag(
      pharmacy.id.toString(),
      pharmacy.updatedAt,
      contentType,
    );
    const notModified = imageNotModifiedResponse(
      request,
      etag,
      PUBLIC_IMAGE_CACHE_CONTROL,
    );
    if (notModified) return notModified;

    const image = await prisma.pharmacy.findUnique({
      where: { id: pharmacyId },
      select: { imageData: true },
    });
    if (!image?.imageData) {
      return json({ detail: "No pharmacy image." }, { status: 404 });
    }
    const response = imageResponse(
      image.imageData,
      contentType,
      PUBLIC_IMAGE_CACHE_CONTROL,
    );
    response.headers.set("ETag", etag);
    return response;
  } catch (err) {
    return routeError(err);
  }
}
