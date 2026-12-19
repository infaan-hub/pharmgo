// POST /api/auth/logout — revoke the refresh session and clear the cookie.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { logoutUser } from "@/services/auth.service";
import { authenticate } from "@/lib/auth/request";
import {
  clearRefreshCookie,
  getRefreshCookie,
  isSecureRequest,
} from "@/lib/session-cookie";

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    const refreshToken = await getRefreshCookie();
    if (auth.ok) {
      await logoutUser(auth.user.id, refreshToken);
    } else if (refreshToken) {
      // No valid access token: still revoke the presented refresh token.
      await logoutUser(0n, refreshToken).catch(() => undefined);
    }
    await clearRefreshCookie(isSecureRequest(request));
    return json({ detail: "Successfully logged out." });
  } catch (err) {
    return routeError(err);
  }
}
