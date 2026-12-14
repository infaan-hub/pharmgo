import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { normalizeRole } from "@/lib/auth/roles";
import { pharmacyAssignmentError } from "@/lib/pharmacy-access";
import {
  parsePharmacyId,
  pharmacySeatError,
} from "@/services/pharmacy.service";
import { parsePagination, pageEnvelope } from "@/lib/pagination";
import type { CurrentUser } from "@/lib/auth/request";

export class UserAdminError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "UserAdminError";
  }
}

export function userDTO(u: {
  id: bigint;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  address: string | null;
  role: string;
  isActive: boolean;
  isStaff: boolean;
  pharmacyId: bigint | null;
  failedLoginAttempts: number;
  loginLockedAt: Date | null;
  lastLogin: Date | null;
  createdAt: Date;
  pharmacy?: { id: bigint; name: string } | null;
}) {
  return {
    id: u.id.toString(),
    username: u.username,
    email: u.email,
    full_name: u.fullName,
    phone: u.phone,
    address: u.address ?? "",
    role: u.role,
    is_active: u.isActive,
    is_staff: u.isStaff,
    pharmacy_id: u.pharmacyId?.toString() ?? null,
    pharmacy_name: u.pharmacy?.name ?? null,
    locked: u.loginLockedAt !== null,
    failed_login_attempts: u.failedLoginAttempts,
    last_login: u.lastLogin?.toISOString() ?? null,
    created_at: u.createdAt.toISOString(),
  };
}

export async function listUsers(
  query: {
    page?: string;
    page_size?: string;
    search?: string;
    role?: string;
    pharmacy_id?: string;
  },
  origin: string,
) {
  const pagination = parsePagination(query);
  const where: Prisma.UserWhereInput = {};
  if (query.role) {
    const role = normalizeRole(query.role);
    if (["admin", "manager", "dispenser", "viewer"].includes(role)) {
      where.role = role as never;
    }
  }
  const pharmacyId = parsePharmacyId(query.pharmacy_id);
  if (pharmacyId && pharmacyId !== null) where.pharmacyId = pharmacyId;
  if (query.search) {
    where.OR = [
      { username: { contains: query.search, mode: "insensitive" } },
      { email: { contains: query.search, mode: "insensitive" } },
      { fullName: { contains: query.search, mode: "insensitive" } },
      { phone: { contains: query.search, mode: "insensitive" } },
    ];
  }
  const [count, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      include: { pharmacy: { select: { id: true, name: true } } },
    }),
  ]);
  return pageEnvelope(rows.map(userDTO), count, pagination, origin, "/api/users");
}

export interface UpdateUserInput {
  role?: string;
  pharmacy_id?: string | null;
  is_active?: boolean;
  locked?: boolean;
  full_name?: string;
  phone?: string;
  email?: string;
}

export async function updateUser(
  actor: CurrentUser,
  targetId: bigint,
  input: UpdateUserInput,
) {
  const existing = await prisma.user.findUnique({
    where: { id: targetId },
    include: { pharmacy: { select: { id: true, name: true } } },
  });
  if (!existing) throw new UserAdminError("User not found.", 404);

  const nextRole = input.role !== undefined ? normalizeRole(input.role) : normalizeRole(existing.role);
  if (!["admin", "manager", "dispenser", "viewer"].includes(nextRole)) {
    throw new UserAdminError("Invalid role.", 400);
  }

  let nextPharmacyId: bigint | null = existing.pharmacyId;
  if (input.pharmacy_id !== undefined) {
    const parsed = parsePharmacyId(input.pharmacy_id);
    if (parsed === undefined) throw new UserAdminError("Invalid pharmacy.", 400);
    nextPharmacyId = parsed;
  }

  const assignmentError = pharmacyAssignmentError(nextRole, nextPharmacyId);
  if (assignmentError) throw new UserAdminError(assignmentError, 400);

  const roleChanged = nextRole !== normalizeRole(existing.role);
  const pharmacyChanged = nextPharmacyId?.toString() !== existing.pharmacyId?.toString();

  if ((roleChanged || pharmacyChanged) && nextPharmacyId) {
    const seatError = await pharmacySeatError(
      nextPharmacyId,
      nextRole,
      targetId,
    );
    if (seatError) throw new UserAdminError(seatError, 409);
  }
  if (nextPharmacyId) {
    const pharmacy = await prisma.pharmacy.findUnique({
      where: { id: nextPharmacyId },
    });
    if (!pharmacy) throw new UserAdminError("Pharmacy not found.", 404);
  }

  if (input.is_active === false) {
    if (targetId === actor.id) {
      throw new UserAdminError("You cannot deactivate your own account.", 400);
    }
    if (nextRole === "admin" && existing.isActive) {
      const activeAdmins = await prisma.user.count({
        where: { role: "admin", isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new UserAdminError("Cannot deactivate the last active administrator.", 400);
      }
    }
  }

  if (input.phone) {
    const clash = await prisma.user.findFirst({
      where: { phone: input.phone, id: { not: targetId } },
      select: { id: true },
    });
    if (clash) throw new UserAdminError("Another account already uses that phone number.", 409);
  }
  if (input.email) {
    const clash = await prisma.user.findFirst({
      where: { email: { equals: input.email, mode: "insensitive" }, id: { not: targetId } },
      select: { id: true },
    });
    if (clash) throw new UserAdminError("Another account already uses that email.", 409);
  }

  const data: Prisma.UserUpdateInput = {
    role: nextRole as never,
    pharmacy: nextPharmacyId
      ? { connect: { id: nextPharmacyId } }
      : { disconnect: true },
    ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
    ...(input.full_name !== undefined ? { fullName: input.full_name } : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
    ...(input.locked !== undefined
      ? input.locked
        ? { loginLockedAt: new Date() }
        : { loginLockedAt: null, failedLoginAttempts: 0 }
      : {}),
  };

  const updated = await prisma.user.update({
    where: { id: targetId },
    data,
    include: { pharmacy: { select: { id: true, name: true } } },
  });

  // Deactivation ends the session immediately.
  if (input.is_active === false) {
    await prisma.refreshToken
      .updateMany({
        where: { userId: targetId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      .catch(() => undefined);
  }

  await recordAuditLog({
    actorId: actor.id,
    action: "USER_UPDATED",
    entityType: "USER",
    entityId: targetId.toString(),
    summary: `User @${existing.username} updated (${existing.role} → ${nextRole}).`,
    metadata: {
      roleChanged,
      pharmacyChanged,
      deactivated: input.is_active === false,
      lockedChanged: input.locked !== undefined,
    },
  });

  if (targetId !== actor.id && (roleChanged || input.is_active === false)) {
    await createNotification({
      recipientId: targetId,
      pharmacyId: nextPharmacyId,
      type: input.is_active === false ? "ACCOUNT_DISABLED" : "ACCOUNT_UPDATED",
      severity: "warning",
      title: input.is_active === false ? "Account disabled" : "Account updated",
      body:
        input.is_active === false
          ? "Your account was disabled by an administrator. You have been signed out."
          : `Your role changed to ${nextRole}. Please sign in again.`,
      linkPath: "/profile",
      entityType: "USER",
      entityId: targetId.toString(),
    }).catch(() => undefined);
  }

  return userDTO(updated);
}

export async function deleteUser(actor: CurrentUser, targetId: bigint) {
  if (targetId === actor.id) {
    throw new UserAdminError("You cannot delete your own account.", 400);
  }
  const existing = await prisma.user.findUnique({ where: { id: targetId } });
  if (!existing) throw new UserAdminError("User not found.", 404);
  if (normalizeRole(existing.role) === "admin" && existing.isActive) {
    const activeAdmins = await prisma.user.count({
      where: { role: "admin", isActive: true },
    });
    if (activeAdmins <= 1) {
      throw new UserAdminError("Cannot delete the last active administrator.", 400);
    }
  }
  await prisma.user.delete({ where: { id: targetId } });
  await recordAuditLog({
    actorId: actor.id,
    action: "USER_DELETED",
    entityType: "USER",
    entityId: targetId.toString(),
    summary: `User @${existing.username} deleted.`,
  });
}
