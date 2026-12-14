// GET/PATCH /api/auth/me — current profile.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAuth } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { toAuthUserDTO, updateUserProfile } from "@/services/auth.service";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAuth(request);
    if (!guard.ok) return guard.response;
    const user = await prisma.user.findUnique({
      where: { id: guard.user.id },
    });
    if (!user) return json({ detail: "User not found." }, { status: 404 });
    return json({ user: toAuthUserDTO(user) });
  } catch (err) {
    return routeError(err);
  }
}

async function handlePATCH(request: NextRequest) {
  try {
    const guard = await requireAuth(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const user = await updateUserProfile(guard.user.id, {
      first_name:
        typeof body.first_name === "string" ? body.first_name : undefined,
      last_name:
        typeof body.last_name === "string" ? body.last_name : undefined,
      full_name:
        typeof body.full_name === "string" ? body.full_name : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      address: typeof body.address === "string" ? body.address : undefined,
    });
    return json({ user });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const PATCH = withRls(handlePATCH);
