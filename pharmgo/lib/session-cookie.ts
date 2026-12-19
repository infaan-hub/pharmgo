import type { NextRequest } from "next/server";
import { cookies } from "next/headers";

export const REFRESH_COOKIE = "refresh_token";

/** True when the request reached us over HTTPS (directly or via a proxy).
 *  Deriving `Secure` from the actual request keeps cookies working when a
 *  production build is opened over plain HTTP during local/mobile testing,
 *  instead of silently dropping the session cookie. */
export function isSecureRequest(request: NextRequest): boolean {
  const forwarded = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwarded) return forwarded === "https";
  return request.nextUrl.protocol === "https:";
}

export async function setRefreshCookie(
  token: string,
  maxAgeSeconds: number,
  secure: boolean = process.env.NODE_ENV === "production",
) {
  const store = await cookies();
  store.set(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: Math.max(0, maxAgeSeconds),
  });
}

export async function clearRefreshCookie(
  secure: boolean = process.env.NODE_ENV === "production",
) {
  const store = await cookies();
  store.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
}

export async function getRefreshCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(REFRESH_COOKIE)?.value ?? null;
}
