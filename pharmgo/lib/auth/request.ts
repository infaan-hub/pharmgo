// Request authentication & RBAC guards shared by all protected Route Handlers.

import type { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { verifyAccessToken, verifyRefreshToken } from "@/lib/auth/jwt";
import {
  ADMIN_ROLES,
  EXPLORE_ROLES,
  INVENTORY_ROLES,
  MANAGER_ROLES,
  POS_ROLES,
  PRODUCT_ROLES,
  STAFF_ROLES,
  normalizeRole,
} from "@/lib/auth/roles";
import { forbidden, unauthorized } from "@/lib/http";
import { isSubscriptionLoginAllowed } from "@/lib/subscription";

export interface CurrentUser {
  id: bigint;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  address: string | null;
  role: string;
  isActive: boolean;
  pharmacyId: bigint | null;
}

export type AuthResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; error: string; expired: boolean };

export type GuardResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; response: NextResponse };

/**
 * Minimal user projection for authenticated requests. Avoids loading
 * password hashes and unrelated profile columns on every API call while
 * keeping the pharmacy subscription fields required by the access gate.
 */
const AUTH_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  phone: true,
  address: true,
  role: true,
  isActive: true,
  loginLockedAt: true,
  pharmacyId: true,
  pharmacy: {
    select: {
      subscriptionStartAt: true,
      subscriptionEndAt: true,
      subscriptionBonusDays: true,
    },
  },
} satisfies Prisma.UserSelect;

export function extractBearerToken(req: Request | NextRequest): string | null {
  const header =
    req.headers.get("authorization") || req.headers.get("Authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const raw = match?.[1];
  return raw ? raw.trim() || null : null;
}

export async function authenticateTokenString(
  token: string | null | undefined,
): Promise<AuthResult> {
  if (!token || !token.trim()) {
    return {
      ok: false,
      error: "Authentication credentials were not provided.",
      expired: false,
    };
  }

  let claims;
  try {
    claims = await verifyAccessToken(token.trim());
  } catch (err) {
    const expired =
      err instanceof Error && (err as { code?: string }).code === "expired";
    return {
      ok: false,
      error: expired ? "Token has expired." : "Invalid token.",
      expired,
    };
  }

  let id: bigint;
  try {
    id = BigInt(claims.sub);
  } catch {
    return { ok: false, error: "Invalid token.", expired: false };
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: AUTH_USER_SELECT,
  });
  if (!user || !user.isActive) {
    return { ok: false, error: "User not found or inactive.", expired: false };
  }
  if (user.loginLockedAt) {
    return {
      ok: false,
      error:
        "This account is locked after too many failed sign-in attempts. Ask an administrator to unblock it.",
      expired: true,
    };
  }
  // Role changed since this token was issued: treat as expired so the
  // client refreshes — refresh also rejects the stale role.
  if (normalizeRole(claims.role) !== normalizeRole(user.role)) {
    return {
      ok: false,
      error: "Your account role has changed. Please sign in again.",
      expired: true,
    };
  }

  // Pharmacy staff whose subscription is not active lose access immediately.
  const activeRole = normalizeRole(user.role);
  if (
    (activeRole === "manager" || activeRole === "dispenser") &&
    user.pharmacyId
  ) {
    const allowed = isSubscriptionLoginAllowed({
      startAt: user.pharmacy?.subscriptionStartAt ?? null,
      endAt: user.pharmacy?.subscriptionEndAt ?? null,
      bonusDays: user.pharmacy?.subscriptionBonusDays ?? 0,
    });
    if (!allowed) {
      return {
        ok: false,
        error:
          "Your pharmacy subscription is not active. Please sign in again after your administrator renews it.",
        expired: true,
      };
    }
  }

  return { ok: true, user: toCurrentUser(user) };
}

export async function authenticate(
  req: Request | NextRequest,
): Promise<AuthResult> {
  return authenticateTokenString(extractBearerToken(req));
}

export async function requireAuth(
  req: Request | NextRequest,
): Promise<GuardResult> {
  const auth = await authenticate(req);
  if (!auth.ok) return { ok: false, response: unauthorized(auth.error) };
  return { ok: true, user: auth.user };
}

/**
 * Media URLs rendered by <img> tags cannot send the Bearer header, so the
 * browser's HttpOnly refresh cookie is accepted as a fallback for GET image
 * routes. The token is verified read-only (no rotation).
 */
async function authenticateRefreshCookie(
  req: NextRequest,
): Promise<AuthResult> {
  const token = req.cookies?.get("refresh_token")?.value;
  if (!token) {
    return {
      ok: false,
      error: "Authentication credentials were not provided.",
      expired: false,
    };
  }
  let claims;
  try {
    claims = await verifyRefreshToken(token);
  } catch {
    return { ok: false, error: "Invalid session.", expired: true };
  }
  let claimsSub: bigint;
  try {
    claimsSub = BigInt(claims.sub);
  } catch {
    return { ok: false, error: "Invalid session.", expired: true };
  }
  // Look up the refresh record and the claims-subject user concurrently;
  // only re-fetch when the stored record points at a different subject.
  const [record, subjectUser] = await Promise.all([
    prisma.refreshToken
      .findUnique({ where: { jti: claims.jti } })
      .catch(() => null),
    prisma.user.findUnique({
      where: { id: claimsSub },
      select: AUTH_USER_SELECT,
    }),
  ]);
  if (record) {
    if (
      record.revokedAt ||
      record.replacedBy ||
      record.expiresAt.getTime() <= Date.now()
    ) {
      return {
        ok: false,
        error: "Session expired. Please sign in again.",
        expired: true,
      };
    }
  }
  const user =
    record && record.userId !== claimsSub
      ? await prisma.user.findUnique({
          where: { id: record.userId },
          select: AUTH_USER_SELECT,
        })
      : subjectUser;
  if (!user || !user.isActive) {
    return { ok: false, error: "User not found or inactive.", expired: false };
  }
  if (user.loginLockedAt) {
    return {
      ok: false,
      error:
        "This account is locked after too many failed sign-in attempts. Ask an administrator to unblock it.",
      expired: true,
    };
  }
  if (normalizeRole(claims.role) !== normalizeRole(user.role)) {
    return {
      ok: false,
      error: "Your account role has changed. Please sign in again.",
      expired: true,
    };
  }
  const activeRole = normalizeRole(user.role);
  if (
    (activeRole === "manager" || activeRole === "dispenser") &&
    user.pharmacyId
  ) {
    const allowed = isSubscriptionLoginAllowed({
      startAt: user.pharmacy?.subscriptionStartAt ?? null,
      endAt: user.pharmacy?.subscriptionEndAt ?? null,
      bonusDays: user.pharmacy?.subscriptionBonusDays ?? 0,
    });
    if (!allowed) {
      return {
        ok: false,
        error:
          "Your pharmacy subscription is not active. Please sign in again after your administrator renews it.",
        expired: true,
      };
    }
  }
  return { ok: true, user: toCurrentUser(user) };
}

/** Signed-in user for a GET media route: Bearer token or session cookie. */
export async function requireAuthForMedia(
  req: NextRequest,
): Promise<GuardResult> {
  const auth = await authenticate(req);
  const effective = auth.ok ? auth : await authenticateRefreshCookie(req);
  if (!effective.ok) {
    return { ok: false, response: unauthorized(effective.error) };
  }
  return { ok: true, user: effective.user };
}

/** Role check for a GET media route: Bearer token or session cookie. */
export async function requireRolesForMedia(
  req: NextRequest,
  roles: readonly string[],
  forbiddenDetail = "You do not have permission to perform this action.",
): Promise<GuardResult> {
  const auth = await authenticate(req);
  const effective = auth.ok ? auth : await authenticateRefreshCookie(req);
  if (!effective.ok) {
    return { ok: false, response: unauthorized(effective.error) };
  }
  if (!roles.includes(normalizeRole(effective.user.role))) {
    return { ok: false, response: forbidden(forbiddenDetail) };
  }
  return { ok: true, user: effective.user };
}

export async function requireRoles(
  req: Request | NextRequest,
  roles: readonly string[],
  forbiddenDetail = "You do not have permission to perform this action.",
): Promise<GuardResult> {
  const auth = await authenticate(req);
  if (!auth.ok) return { ok: false, response: unauthorized(auth.error) };
  const normalized = normalizeRole(auth.user.role);
  if (!roles.includes(normalized)) {
    return { ok: false, response: forbidden(forbiddenDetail) };
  }
  return { ok: true, user: auth.user };
}

export function requireExplorer(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    EXPLORE_ROLES,
    "Authorized pharmacy viewer or staff access is required.",
  );
}

/** `requireExplorer` for GET media routes (Bearer or session cookie). */
export function requireExplorerForMedia(
  req: NextRequest,
): Promise<GuardResult> {
  return requireRolesForMedia(
    req,
    EXPLORE_ROLES,
    "Authorized pharmacy viewer or staff access is required.",
  );
}

/** `requireProductManager` for GET media routes (Bearer or session cookie). */
export function requireProductManagerForMedia(
  req: NextRequest,
): Promise<GuardResult> {
  return requireRolesForMedia(
    req,
    PRODUCT_ROLES,
    "Dispenser, pharmacy manager, or administrator permission is required to manage medicines.",
  );
}

export function requireStaff(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(req, STAFF_ROLES, "Staff access is required for this operation.");
}

export function requirePos(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    POS_ROLES,
    "Dispenser, pharmacy manager, or administrator permission is required for POS.",
  );
}

export function requireProductManager(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    PRODUCT_ROLES,
    "Dispenser, pharmacy manager, or administrator permission is required to manage medicines.",
  );
}

export function requireInventory(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    INVENTORY_ROLES,
    "Pharmacy manager or administrator permission is required for inventory operations.",
  );
}

export function requireManager(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    MANAGER_ROLES,
    "Pharmacy manager or administrator permission is required.",
  );
}

export function requireAdmin(
  req: Request | NextRequest,
): Promise<GuardResult> {
  return requireRoles(
    req,
    ADMIN_ROLES,
    "Administrator permission is required.",
  );
}

export function toCurrentUser(user: {
  id: bigint;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  address: string | null;
  role: string;
  isActive: boolean;
  pharmacyId: bigint | null;
}): CurrentUser {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    address: user.address,
    role: user.role,
    isActive: user.isActive,
    pharmacyId: user.pharmacyId,
  };
}
