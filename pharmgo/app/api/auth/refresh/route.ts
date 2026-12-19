// POST /api/auth/refresh — rotate the HttpOnly refresh cookie.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { refreshTokens, AuthError } from "@/services/auth.service";
import {
  getRefreshCookie,
  isSecureRequest,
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
      // No session was presented at all (first visit / signed-out probe):
      // not an error — answer 200 with no access token so browsers don't
      // log a spurious 401 on every public page load. A presented-but-
      // invalid/revoked token still fails 401 below.
      return json({ access: null });
    }

    const result = await refreshTokens(
      token,
      typeof body?.clientKind === "string" ? body.clientKind : null,
    );

    await setRefreshCookie(
      result.refresh,
      result.refreshMaxAgeSeconds,
      isSecureRequest(request),
    );
    return json({ access: result.access, user: result.user });
  } catch (err) {
    if (err instanceof AuthError) {
      // Do not clear the cookie here: a concurrent request from another
      // tab/PWA window sharing this cookie jar may have just rotated it to
      // a fresh valid token. Clearing would sign that live session out.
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
