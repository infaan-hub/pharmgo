// POST /api/auth/admin-login — administrator sign-in (admin accounts only).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { loginUser, AuthError } from "@/services/auth.service";
import {
  isSecureRequest,
  setRefreshCookie,
} from "@/lib/session-cookie";
import { extractClientIp } from "@/lib/rate-limit";
import { detectSessionClientKindServer } from "@/lib/session-kind";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const identifier =
      typeof body?.identifier === "string"
        ? body.identifier
        : typeof body?.username === "string"
          ? body.username
          : "";
    const password = typeof body?.password === "string" ? body.password : "";

    const result = await loginUser(identifier, password, {
      adminOnly: true,
      ip: extractClientIp(request.headers),
      deviceId:
        typeof body?.deviceId === "string" ? body.deviceId : null,
      clientKind:
        typeof body?.clientKind === "string"
          ? body.clientKind
          : detectSessionClientKindServer(request.headers),
    });

    await setRefreshCookie(
      result.refresh,
      result.refreshMaxAgeSeconds,
      isSecureRequest(request),
    );
    return json({ access: result.access, user: result.user });
  } catch (err) {
    if (err instanceof AuthError) {
      return json({ detail: err.message }, { status: err.status });
    }
    return routeError(err);
  }
}
