// GET/POST/DELETE /api/auth/me/image — profile photo (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAuth, requireAuthForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse, parseUploadedImage } from "@/lib/media";
import {
  createImageETag,
  imageNotModifiedResponse,
  PRIVATE_IMAGE_CACHE_CONTROL,
  PRIVATE_IMAGE_VARY,
} from "@/lib/image-cache";
import { recordAuditLog } from "@/lib/audit";
import { toAuthUserDTO } from "@/services/auth.service";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAuthForMedia(request);
    if (!guard.ok) return guard.response;
    const user = await prisma.user.findUnique({
      where: { id: guard.user.id },
      select: {
        id: true,
        updatedAt: true,
        profileImageName: true,
        profileImageContentType: true,
      },
    });
    if (!user) {
      return json({ detail: "User not found." }, { status: 404 });
    }
    if (!user.profileImageName && !user.profileImageContentType) {
      return json({ detail: "No profile image." }, { status: 404 });
    }
    const contentType = user.profileImageContentType || "application/octet-stream";
    const etag = createImageETag(
      user.id.toString(),
      user.updatedAt,
      contentType,
    );
    const notModified = imageNotModifiedResponse(
      request,
      etag,
      PRIVATE_IMAGE_CACHE_CONTROL,
      PRIVATE_IMAGE_VARY,
    );
    if (notModified) return notModified;

    const image = await prisma.user.findUnique({
      where: { id: user.id },
      select: { profileImageData: true },
    });
    if (!image?.profileImageData) {
      return json({ detail: "No profile image." }, { status: 404 });
    }
    const response = imageResponse(
      image.profileImageData,
      contentType,
      PRIVATE_IMAGE_CACHE_CONTROL,
    );
    response.headers.set("ETag", etag);
    response.headers.set("Vary", PRIVATE_IMAGE_VARY);
    return response;
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAuth(request);
    if (!guard.ok) return guard.response;
    const image = await parseUploadedImage(request);
    const user = await prisma.user.update({
      where: { id: guard.user.id },
      data: {
        profileImageData: image.data,
        profileImageName: image.name,
        profileImageContentType: image.contentType,
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PROFILE_IMAGE_UPDATED",
      entityType: "USER",
      entityId: guard.user.id.toString(),
      summary: `Profile photo updated by ${guard.user.fullName || guard.user.username}.`,
      metadata: { image_name: image.name, content_type: image.contentType },
    });
    return json({ user: toAuthUserDTO(user) });
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(request: NextRequest) {
  try {
    const guard = await requireAuth(request);
    if (!guard.ok) return guard.response;
    const user = await prisma.user.update({
      where: { id: guard.user.id },
      data: {
        profileImageData: null,
        profileImageName: "",
        profileImageContentType: "",
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PROFILE_IMAGE_REMOVED",
      entityType: "USER",
      entityId: guard.user.id.toString(),
      summary: `Profile photo removed by ${guard.user.fullName || guard.user.username}.`,
    });
    return json({ user: toAuthUserDTO(user) });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
