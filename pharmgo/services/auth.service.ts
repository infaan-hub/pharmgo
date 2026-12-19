// Authentication service.
//
// Handles PBKDF2-SHA256 verification, JWT access + rotating refresh
// tokens persisted in `pharmgo_refresh_token` (with graceful stateless
// fallback if that table is not migrated yet), scoped sign-in
// (administrators at the admin login; managers/dispensers only at their
// own pharmacy's login; viewers cannot sign in), lockout/rate-limit
// abuse controls, subscription gates, and profile/password updates.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  hashPassword,
  isUsablePassword,
  verifyPassword,
} from "@/lib/auth/password";
import {
  normalizeSessionClientKind,
  randomJti,
  refreshSessionDeadline,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  type SessionClientKind,
} from "@/lib/auth/jwt";
import {
  ALL_ROLES,
  canSignInAtAdminLogin,
  canSignInAtPharmacyLogin,
  normalizeRole,
} from "@/lib/auth/roles";
import {
  parsePharmacyId,
  pharmacySeatError,
} from "@/services/pharmacy.service";
import { pharmacyAssignmentError } from "@/lib/pharmacy-access";
import {
  clearFailedLoginAttempts,
  createNotification,
  notifyAdmins,
  recordFailedLoginAttempt,
  sweepDailyLowStockDigest,
  sweepDailySalesDigest,
  sweepEndedSubscriptionAdminAlerts,
  sweepSubscriptionExpiry,
  sweepWeeklyAdminDigest,
} from "@/lib/notifications";
import {
  ACCOUNT_LOCKOUT_MAX_FAILURES,
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/rate-limit";
import { formatBusinessDateTime } from "@/lib/format";
import {
  effectiveSubscriptionEnd,
  subscriptionStatus,
} from "@/lib/subscription";
import { makePasswordSchema } from "@/lib/validation";

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
    public code:
      | "invalid_credentials"
      | "forbidden"
      | "not_found"
      | "conflict"
      | "rate_limited"
      | "bad_request" = "bad_request",
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AuthUserDTO {
  id: string;
  username: string;
  email: string;
  full_name: string;
  phone: string;
  address: string;
  role: string;
  is_active: boolean;
  last_login: string | null;
  created_at: string;
  profile_image_available?: boolean;
  profile_image_url?: string | null;
  pharmacy_id?: string | null;
}

export function toAuthUserDTO(user: {
  id: bigint;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  address: string | null;
  role: string;
  isActive: boolean;
  lastLogin: Date | null;
  createdAt: Date;
  updatedAt?: Date;
  profileImageName?: string;
  profileImageContentType?: string;
  profileImageData?: Uint8Array | Buffer | null;
  pharmacyId?: bigint | null;
}): AuthUserDTO {
  const hasProfileImage = Boolean(
    user.profileImageName ||
      user.profileImageContentType ||
      (user.profileImageData && user.profileImageData.length > 0),
  );
  const versionTs = user.updatedAt
    ? user.updatedAt.getTime()
    : user.createdAt.getTime();

  return {
    id: user.id.toString(),
    username: user.username,
    email: user.email,
    full_name: user.fullName,
    phone: user.phone,
    address: user.address ?? "",
    role: user.role,
    is_active: user.isActive,
    last_login: user.lastLogin ? user.lastLogin.toISOString() : null,
    created_at: user.createdAt.toISOString(),
    profile_image_available: hasProfileImage,
    profile_image_url: hasProfileImage
      ? `/api/auth/me/image?u=${user.id.toString()}&v=${versionTs}`
      : null,
    pharmacy_id: user.pharmacyId ? user.pharmacyId.toString() : null,
  };
}

function isMissingRefreshTable(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

async function issueTokenPairInternal(
  user: { id: bigint; role: string; username: string },
  clientKind: SessionClientKind = "browser",
) {
  const jti = randomJti();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const deadlineSeconds = refreshSessionDeadline(clientKind, nowSeconds);
  const [access, refresh] = await Promise.all([
    signAccessToken(user),
    signRefreshToken(user, jti, {
      clientKind,
      expiresAtSeconds: deadlineSeconds,
    }),
  ]);

  try {
    await prisma.refreshToken.create({
      data: {
        jti,
        userId: user.id,
        expiresAt: new Date(deadlineSeconds * 1000),
      },
    });
  } catch (error) {
    if (!isMissingRefreshTable(error)) throw error;
  }

  return {
    access,
    refresh,
    jti,
    clientKind,
    refreshMaxAgeSeconds: Math.max(0, deadlineSeconds - nowSeconds),
  };
}

export async function issueTokenPair(
  user: { id: bigint; role: string; username: string },
  clientKind: SessionClientKind = "browser",
) {
  const { access, refresh, clientKind: kind, refreshMaxAgeSeconds } =
    await issueTokenPairInternal(user, clientKind);
  return { access, refresh, clientKind: kind, refreshMaxAgeSeconds };
}

export interface LoginScope {
  /** Pharmacy login: only managers/dispensers assigned to this pharmacy. */
  pharmacyId?: bigint | null;
  /** Administrator login: only `admin` accounts. */
  adminOnly?: boolean;
  /** Client IP for per-IP rate limiting (from proxy headers). */
  ip?: string | null;
  /** Stable per-browser device id (new-device sign-in alerts). */
  deviceId?: string | null;
  /** Declared client kind ("app" installed PWA vs "browser"). */
  clientKind?: string | null;
}

/** Login denial message when the pharmacy subscription window is not
 *  active (not started yet, or ended including bonus days); null allows. */
async function subscriptionBlockMessage(
  pharmacyId: bigint,
): Promise<string | null> {
  const pharmacy = await prisma.pharmacy.findUnique({
    where: { id: pharmacyId },
    select: {
      subscriptionStartAt: true,
      subscriptionEndAt: true,
      subscriptionBonusDays: true,
    },
  });
  if (!pharmacy) return null;

  const window = {
    startAt: pharmacy.subscriptionStartAt,
    endAt: pharmacy.subscriptionEndAt,
    bonusDays: pharmacy.subscriptionBonusDays,
  };
  const status = subscriptionStatus(window);
  if (status === "not-set") {
    return "This pharmacy has no active subscription. Contact your administrator to subscribe before signing in.";
  }
  if (status === "scheduled" && window.startAt) {
    return `This pharmacy subscription has not started yet. It starts on ${formatBusinessDateTime(window.startAt)}.`;
  }
  if (status === "ended") {
    const effectiveEnd = effectiveSubscriptionEnd(
      window.endAt,
      window.bonusDays,
    );
    return `Subscription ended${effectiveEnd ? ` on ${formatBusinessDateTime(effectiveEnd)}` : ""}. This account cannot sign in until an administrator renews the subscription.`;
  }
  return null;
}

export async function loginUser(
  identifierRaw: string,
  passwordRaw: string,
  scope: LoginScope = {},
) {
  const identifier = (identifierRaw ?? "").trim();
  const password = passwordRaw ?? "";

  if (!identifier || !password) {
    throw new AuthError("Username and password are required.", 400, "bad_request");
  }

  // Rate limit before any credential work.
  const rateLimit = checkLoginRateLimit(scope.ip ?? null);
  if (rateLimit.blocked) {
    const minutes = Math.max(1, Math.ceil(rateLimit.retryAfterSeconds / 60));
    throw new AuthError(
      `Too many failed sign-in attempts. Please try again in ${minutes} minute(s).`,
      429,
      "rate_limited",
    );
  }

  const user = await prisma.user.findFirst({
    where: { username: { equals: identifier, mode: "insensitive" } },
  });

  if (
    !user ||
    !isUsablePassword(user.password) ||
    !verifyPassword(password, user.password)
  ) {
    recordLoginFailure(scope.ip ?? null);
    if (user) {
      const attempts = user.failedLoginAttempts + 1;
      const lockNow =
        !user.loginLockedAt && attempts >= ACCOUNT_LOCKOUT_MAX_FAILURES;
      await Promise.all([
        prisma.user
          .update({
            where: { id: user.id },
            data: {
              failedLoginAttempts: attempts,
              ...(lockNow ? { loginLockedAt: new Date() } : {}),
            },
          })
          .catch(() => undefined),
        lockNow
          ? notifyAdmins({
              type: "ACCOUNT_LOCKED",
              severity: "critical",
              title: "Account locked after failed sign-ins",
              body: `@${user.username} was locked after ${attempts} failed sign-in attempts. Unblock it from the Users page.`,
              linkPath: "/users",
              entityType: "USER",
              entityId: user.id.toString(),
            }).catch(() => undefined)
          : Promise.resolve(0),
      ]);
    }
    if (recordFailedLoginAttempt(identifier)) {
      await notifyAdmins({
        type: "FAILED_LOGIN_BURST",
        severity: "critical",
        title: "Repeated failed logins",
        body: `"${identifier}" failed to sign in 5 times within 10 minutes.`,
        linkPath: "/users",
        entityType: "USER",
        entityId: identifier,
      }).catch(() => undefined);
    }
    throw new AuthError("Invalid credentials.", 401, "invalid_credentials");
  }

  if (!user.isActive) {
    throw new AuthError("This account is disabled.", 403, "forbidden");
  }

  if (user.loginLockedAt) {
    throw new AuthError(
      "This account is locked after too many failed sign-in attempts. Ask an administrator to unblock it.",
      403,
      "forbidden",
    );
  }

  // Scoped sign-in gates (checked only after the password matches, so they
  // never leak account existence to unauthenticated callers).
  if (scope.adminOnly) {
    if (!canSignInAtAdminLogin(user.role)) {
      recordLoginFailure(scope.ip ?? null);
      if (recordFailedLoginAttempt(identifier)) {
        await notifyAdmins({
          type: "WRONG_LOGIN_PAGE",
          severity: "warning",
          title: "Repeated wrong-login attempts",
          body: `"${identifier}" repeatedly tried to sign in at the administrator login page.`,
          linkPath: "/users",
          entityType: "USER",
          entityId: identifier,
        }).catch(() => undefined);
      }
      throw new AuthError(
        "This account is not an administrator. Use your pharmacy login page.",
        403,
        "forbidden",
      );
    }
  } else if (scope.pharmacyId) {
    if (
      !canSignInAtPharmacyLogin(user.role, user.pharmacyId, scope.pharmacyId)
    ) {
      recordLoginFailure(scope.ip ?? null);
      if (recordFailedLoginAttempt(identifier)) {
        await notifyAdmins({
          type: "WRONG_LOGIN_PAGE",
          severity: "warning",
          title: "Repeated wrong-login attempts",
          body: `"${identifier}" repeatedly tried to sign in at a pharmacy login page that does not belong to their account.`,
          linkPath: "/users",
          entityType: "USER",
          entityId: identifier,
        }).catch(() => undefined);
      }
      throw new AuthError(
        "This account is not assigned to this pharmacy.",
        403,
        "forbidden",
      );
    }

    const blockMessage = await subscriptionBlockMessage(scope.pharmacyId);
    if (blockMessage) {
      await sweepSubscriptionExpiry(user).catch(() => undefined);
      throw new AuthError(blockMessage, 403, "forbidden");
    }
  } else {
    throw new AuthError(
      "Select your pharmacy or administrator login to sign in.",
      400,
      "bad_request",
    );
  }

  clearFailedLoginAttempts(identifier);
  clearLoginFailures(scope.ip ?? null);

  // New-device sign-in alert.
  const deviceId = scope.deviceId?.trim()
    ? scope.deviceId.trim().slice(0, 80)
    : null;
  const newDeviceAlert =
    deviceId && user.lastLoginDeviceId && user.lastLoginDeviceId !== deviceId
      ? createNotification({
          recipientId: user.id,
          pharmacyId: user.pharmacyId,
          type: "NEW_DEVICE_SIGNIN",
          severity: "warning",
          title: "New sign-in on a new device",
          body: "Your account just signed in from a new device. If this wasn't you, ask an administrator to secure the account.",
          linkPath: "/profile",
          entityType: "USER",
          entityId: user.id.toString(),
          dedupeKey: `NEW_DEVICE_SIGNIN:${user.id.toString()}:${deviceId}`,
          dedupeOnce: true,
        }).catch(() => 0)
      : Promise.resolve(0);

  // Surface any due digests/notices in the inbox right away (fallbacks
  // for the daily cron; all deduped). The sweeps, device alert, last-login
  // stamp, and token pair are independent, so run them concurrently; each
  // dedupe pre-check makes repeated sign-ins cheap once delivered.
  const [tokens] = await Promise.all([
    issueTokenPair(user, normalizeSessionClientKind(scope.clientKind)),
    prisma.user
      .update({
        where: { id: user.id },
        data: {
          ...(user.failedLoginAttempts > 0 ? { failedLoginAttempts: 0 } : {}),
          lastLogin: new Date(),
          ...(deviceId ? { lastLoginDeviceId: deviceId } : {}),
          ...(scope.ip ? { lastLoginIp: scope.ip.slice(0, 64) } : {}),
        },
      })
      .catch(() => undefined),
    sweepSubscriptionExpiry(user).catch(() => undefined),
    sweepDailySalesDigest(user).catch(() => undefined),
    sweepDailyLowStockDigest(user).catch(() => undefined),
    sweepWeeklyAdminDigest(user).catch(() => undefined),
    sweepEndedSubscriptionAdminAlerts(user).catch(() => undefined),
    newDeviceAlert,
  ]);
  return { ...tokens, user: toAuthUserDTO(user) };
}

export async function refreshTokens(
  refreshToken: string,
  clientKindHint?: string | null,
) {
  let claims;
  try {
    claims = await verifyRefreshToken(refreshToken);
  } catch {
    throw new AuthError(
      "Session expired. Please sign in again.",
      401,
      "invalid_credentials",
    );
  }

  let userId: bigint;
  try {
    userId = BigInt(claims.sub);
  } catch {
    throw new AuthError("Invalid refresh token.", 401, "invalid_credentials");
  }

  let trackTable = true;
  let presentedRecord: { jti: string } | null = null;
  try {
    const record = await prisma.refreshToken.findUnique({
      where: { jti: claims.jti },
    });
    if (record) {
      if (
        record.revokedAt ||
        record.replacedBy ||
        record.expiresAt.getTime() <= Date.now()
      ) {
        throw new AuthError(
          "Session expired. Please sign in again.",
          401,
          "invalid_credentials",
        );
      }
      userId = record.userId;
      presentedRecord = record;
    }
  } catch (error) {
    if (error instanceof AuthError) throw error;
    if (isMissingRefreshTable(error)) {
      trackTable = false;
    } else {
      throw error;
    }
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) {
    throw new AuthError(
      "Account not found or disabled.",
      401,
      "invalid_credentials",
    );
  }
  if (normalizeRole(user.role) === "viewer") {
    throw new AuthError(
      "Viewer accounts cannot sign in.",
      401,
      "invalid_credentials",
    );
  }
  if (user.loginLockedAt) {
    throw new AuthError(
      "This account is locked after too many failed sign-in attempts. Ask an administrator to unblock it.",
      401,
      "invalid_credentials",
    );
  }
  if (normalizeRole(claims.role) !== normalizeRole(user.role)) {
    throw new AuthError(
      "Your account role has changed. Please sign in again.",
      401,
      "invalid_credentials",
    );
  }

  // Pharmacy subscription lapse ends the session at refresh time.
  const role = normalizeRole(user.role);
  if ((role === "manager" || role === "dispenser") && user.pharmacyId) {
    const blockMessage = await subscriptionBlockMessage(user.pharmacyId);
    if (blockMessage) {
      throw new AuthError(blockMessage, 401, "invalid_credentials");
    }
  }

  const kind = normalizeSessionClientKind(
    // Refreshing from an installed app (desktop/iOS/Android) upgrades the
    // session to the long-lived sliding window even if it was first created
    // in a browser tab, so the app never auto-signs-out.
    clientKindHint === "app"
      ? "app"
      : (claims.client_kind ?? clientKindHint ?? undefined),
  );
  const tokens = await issueTokenPairInternal(user, kind);

  if (trackTable && presentedRecord) {
    await prisma.refreshToken
      .update({
        where: { jti: presentedRecord.jti },
        data: { revokedAt: new Date(), replacedBy: tokens.jti },
      })
      .catch(() => undefined);
  }

  return {
    access: tokens.access,
    refresh: tokens.refresh,
    clientKind: tokens.clientKind,
    refreshMaxAgeSeconds: tokens.refreshMaxAgeSeconds,
    user: toAuthUserDTO(user),
  };
}

export async function logoutUser(
  userId: bigint,
  refreshToken?: string | null,
): Promise<void> {
  try {
    if (refreshToken) {
      const claims = await verifyRefreshToken(refreshToken).catch(() => null);
      if (claims) {
        await prisma.refreshToken.updateMany({
          where: { jti: claims.jti, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return;
      }
    }
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } catch (error) {
    if (!isMissingRefreshTable(error)) throw error;
  }
}

// ---------------------------------------------------------------------------
// Admin-provisioned accounts
// ---------------------------------------------------------------------------

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  phone: string;
  role?: string;
  pharmacy_id?: string;
}

export async function adminCreateUser(input: RegisterInput) {
  const role = normalizeRole(input.role ?? "dispenser");
  if (!ALL_ROLES.includes(role as (typeof ALL_ROLES)[number])) {
    throw new AuthError("Invalid role.", 400, "bad_request");
  }
  if (role === "admin") {
    throw new AuthError(
      "Administrator accounts are seeded directly in the database.",
      400,
      "bad_request",
    );
  }

  const pw = makePasswordSchema({
    username: input.username,
    email: input.email,
    firstName: input.first_name,
    lastName: input.last_name,
  }).safeParse(input.password);
  if (!pw.success) {
    throw new AuthError(pw.error.issues[0]?.message ?? "Invalid password.", 400, "bad_request");
  }

  const pharmacyParsed = parsePharmacyId(input.pharmacy_id);
  if (pharmacyParsed === undefined) {
    throw new AuthError("Invalid pharmacy.", 400, "bad_request");
  }
  const assignmentError = pharmacyAssignmentError(role, pharmacyParsed);
  if (assignmentError) {
    throw new AuthError(assignmentError, 400, "bad_request");
  }
  if (pharmacyParsed) {
    const pharmacy = await prisma.pharmacy.findUnique({
      where: { id: pharmacyParsed },
    });
    if (!pharmacy) throw new AuthError("Pharmacy not found.", 404, "not_found");
    const seatError = await pharmacySeatError(pharmacyParsed, role);
    if (seatError) throw new AuthError(seatError, 409, "conflict");
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { username: { equals: input.username, mode: "insensitive" } },
        { email: { equals: input.email, mode: "insensitive" } },
        { phone: input.phone },
      ],
    },
    select: { id: true },
  });
  if (existing) {
    throw new AuthError(
      "A user with that username, email, or phone already exists.",
      409,
      "conflict",
    );
  }

  const fullName =
    input.full_name?.trim() ||
    [input.first_name, input.last_name].filter(Boolean).join(" ").trim() ||
    input.username;

  const user = await prisma.user.create({
    data: {
      username: input.username.toLowerCase(),
      email: input.email,
      phone: input.phone,
      fullName,
      firstName: input.first_name ?? "",
      lastName: input.last_name ?? "",
      password: hashPassword(input.password),
      role: role as never,
      pharmacyId: pharmacyParsed ?? null,
      isStaff: role === "admin",
    },
  });
  return toAuthUserDTO(user);
}

export async function updateUserProfile(
  userId: bigint,
  input: {
    first_name?: string;
    last_name?: string;
    full_name?: string;
    phone?: string;
    address?: string;
  },
) {
  if (input.phone) {
    const clash = await prisma.user.findFirst({
      where: { phone: input.phone, id: { not: userId } },
      select: { id: true },
    });
    if (clash) {
      throw new AuthError(
        "Another account already uses that phone number.",
        409,
        "conflict",
      );
    }
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.first_name !== undefined ? { firstName: input.first_name } : {}),
      ...(input.last_name !== undefined ? { lastName: input.last_name } : {}),
      ...(input.full_name !== undefined ? { fullName: input.full_name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
    },
  });
  return toAuthUserDTO(user);
}

export async function changePassword(
  userId: bigint,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !verifyPassword(currentPassword ?? "", user.password)) {
    throw new AuthError(
      "Current password is incorrect.",
      400,
      "bad_request",
    );
  }
  const pw = makePasswordSchema({
    username: user.username,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  }).safeParse(newPassword);
  if (!pw.success) {
    throw new AuthError(
      pw.error.issues[0]?.message ?? "Invalid password.",
      400,
      "bad_request",
    );
  }
  await prisma.user.update({
    where: { id: userId },
    data: { password: hashPassword(newPassword) },
  });
}
