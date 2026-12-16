// GET/POST/DELETE /api/auth/me/image — profile photo (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAuth, requireAuthForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse, parseUploadedImage } from "@/lib/media";
import { toAuthUserDTO } from "@/services/auth.service";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAuthForMedia(request);
    if (!guard.ok) return guard.response;
    const user = await prisma.user.findUnique({
      where: { id: guard.user.id },
      select: { profileImageData: true, profileImageContentType: true },
    });
    if (!user?.profileImageData) {
      return json({ detail: "No profile image." }, { status: 404 });
    }
    return imageResponse(user.profileImageData, user.profileImageContentType);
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
    return json({ user: toAuthUserDTO(user) });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
