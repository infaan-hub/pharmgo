// POST /api/auth/refresh — rotate the HttpOnly refresh cookie.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { refreshTokens, AuthError } from "@/services/auth.service";
import {
  clearRefreshCookie,
  getRefreshCookie,
  setRefreshCookie,
} from "@/lib/session-cookie";
import { getSessionEndedDetail } from "@/lib/auth/session-ended";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const cookieToken = await getRefreshCookie();
    const bodyToken =
      typeof body?.refresh === "string" ? body.refresh.trim() : "";
    const token = cookieToken || bodyToken || "";
    if (!token) {
      return json(
        { detail: "Session expired. Please sign in again." },
        { status: 401 },
      );
    }

    const result = await refreshTokens(
      token,
      typeof body?.clientKind === "string" ? body.clientKind : null,
    );

    await setRefreshCookie(result.refresh, result.refreshMaxAgeSeconds);
    return json({ access: result.access, user: result.user });
  } catch (err) {
    if (err instanceof AuthError) {
      await clearRefreshCookie().catch(() => undefined);
      return json(
        {
          detail: err.message,
          session_ended_detail: getSessionEndedDetail(err.message),
        },
        { status: err.status },
      );
    }
    return routeError(err);
  }
}
