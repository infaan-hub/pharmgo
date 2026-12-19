// Pharmacy data isolation.
//
// Every medicine belongs to exactly one pharmacy (`Medicine.pharmacyId`).
// Managers and dispensers are pharmacy staff: server-side they are locked
// to their own pharmacy's medicines, stock, movements, and sales no matter
// what a client sends. Admins (and the read-only viewer) are platform-wide
// and may use the optional scope parameter. Legacy medicines with a NULL
// pharmacyId belong to no pharmacy: pharmacy staff cannot see or use them,
// and new medicines must always be assigned to a pharmacy (enforced in
// the medicine create route).

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/request";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";

export type PharmacyScope =
  | { type: "all" }
  | { type: "pharmacy"; pharmacyId: bigint }
  | { type: "none" };

/** Roles tied to a single pharmacy (the branch's own staff). */
export function isPharmacyStaffRole(role: string | null | undefined): boolean {
  const normalized = normalizeRole(role);
  return normalized === "manager" || normalized === "dispenser";
}

/** Platform-wide roles that may view every pharmacy (or all of them). */
export function isPlatformRole(role: string | null | undefined): boolean {
  return isAdminRole(role) || normalizeRole(role) === "viewer";
}

export function ownPharmacyId(user: CurrentUser): bigint | null {
  return user.pharmacyId ?? null;
}

/**
 * Assignment invariant for accounts: every manager/dispenser must be
 * assigned to exactly one pharmacy, and no other role may carry a
 * pharmacy assignment. Returns an error message when violated.
 */
export function pharmacyAssignmentError(
  role: string | null | undefined,
  pharmacyId: bigint | null | undefined,
): string | null {
  if (isPharmacyStaffRole(role)) {
    if (!pharmacyId) {
      return "Manager and dispenser accounts must be assigned to a pharmacy.";
    }
    return null;
  }
  if (pharmacyId) {
    return "Only manager and dispenser accounts can be assigned to a pharmacy.";
  }
  return null;
}

/**
 * Resolves the effective pharmacy scope for a caller.
 * - Pharmacy staff: always their own pharmacy (`none` when unassigned);
 *   any requested scope is ignored.
 * - Platform roles: the requested pharmacy when given, otherwise `all`.
 * - Other roles: treated as platform for scoping; finer ownership checks
 *   happen at the point of use.
 */
export function resolvePharmacyScope(
  user: CurrentUser,
  requestedPharmacyId?: bigint | null,
): PharmacyScope {
  if (isPharmacyStaffRole(user.role)) {
    const own = ownPharmacyId(user);
    return own ? { type: "pharmacy", pharmacyId: own } : { type: "none" };
  }
  return requestedPharmacyId
    ? { type: "pharmacy", pharmacyId: requestedPharmacyId }
    : { type: "all" };
}

/** True when the caller may access a medicine owned by `medicinePharmacyId`. */
export function canAccessMedicine(
  user: CurrentUser,
  medicinePharmacyId: bigint | null,
): boolean {
  if (isPlatformRole(user.role)) return true;
  if (isPharmacyStaffRole(user.role)) {
    const own = ownPharmacyId(user);
    return own !== null && medicinePharmacyId === own;
  }
  return false;
}

/**
 * Prisma fragment restricting a medicine query to the caller's scope:
 * `{}` (all), `{ pharmacyId }` (one pharmacy), or an impossible match for
 * pharmacy staff with no pharmacy assigned.
 */
export function medicineScopeWhere(
  user: CurrentUser,
  requestedPharmacyId?: bigint | null,
): Prisma.MedicineWhereInput {
  const scope = resolvePharmacyScope(user, requestedPharmacyId);
  if (scope.type === "all") return {};
  if (scope.type === "none") return { id: { in: [] } };
  return { pharmacyId: scope.pharmacyId };
}

/**
 * True when the caller may manage (rename/delete) a category: platform
 * roles manage any; pharmacy staff only their own pharmacy's categories
 * (platform categories with NULL pharmacy are admin-managed).
 */
export function canManageCategory(
  user: CurrentUser,
  categoryPharmacyId: bigint | null,
): boolean {
  if (isPlatformRole(user.role)) return true;
  if (!isPharmacyStaffRole(user.role)) return false;
  const own = ownPharmacyId(user);
  return own !== null && categoryPharmacyId === own;
}

/**
 * Category list visibility: new categories belong to exactly one pharmacy
 * and are visible only to that pharmacy's staff (and platform roles).
 * Legacy platform categories (NULL pharmacy) stay visible to — and
 * selectable for medicines by — every pharmacy; they remain admin-managed
 * only (see `canManageCategory`). Platform roles see every category
 * (narrowed to one pharmacy plus platform categories when
 * `exactPharmacyId` is given).
 */
export function categoryListWhere(
  user: CurrentUser,
  exactPharmacyId?: bigint | null,
): Prisma.CategoryWhereInput {
  const scope = resolvePharmacyScope(user, exactPharmacyId);
  if (scope.type === "all") return {};
  if (scope.type === "none") return { id: { in: [] } };
  return {
    OR: [
      { pharmacyId: scope.pharmacyId },
      { pharmacyId: null },
    ],
  };
}

/** Minimal sale shape needed for access decisions. */
export interface SaleAccessShape {
  userPharmacyId: bigint | null;
  itemPharmacyIds: Array<bigint | null>;
}

/**
 * True when the caller may access a sale: platform roles always; pharmacy
 * staff when they rung up the sale or the sale contains one of their
 * pharmacy's medicines.
 */
export function canAccessSale(user: CurrentUser, sale: SaleAccessShape): boolean {
  if (isPlatformRole(user.role)) return true;
  if (!isPharmacyStaffRole(user.role)) return false;
  const own = ownPharmacyId(user);
  if (!own) return false;
  return sale.userPharmacyId === own || sale.itemPharmacyIds.includes(own);
}

/** Loads the access-relevant pharmacy ids for a sale, or null if absent. */
export async function getSaleAccessShape(
  saleId: bigint,
): Promise<SaleAccessShape | null> {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      user: { select: { pharmacyId: true } },
      items: {
        select: { medicine: { select: { pharmacyId: true } } },
      },
    },
  });
  if (!sale) return null;
  return {
    userPharmacyId: sale.user?.pharmacyId ?? null,
    itemPharmacyIds: sale.items.map((item) => item.medicine.pharmacyId),
  };
}

/**
 * Prisma fragment restricting a sale query to the caller's scope. Platform
 * roles keep the legacy "cashier's pharmacy" meaning when scoped; pharmacy
 * staff additionally see sales containing their medicines.
 */
export function saleScopeWhere(
  user: CurrentUser,
  requestedPharmacyId?: bigint | null,
): Prisma.SaleWhereInput {
  const scope = resolvePharmacyScope(user, requestedPharmacyId);
  if (scope.type === "all") return {};
  if (scope.type === "none") return { id: { in: [] } };
  if (isPharmacyStaffRole(user.role)) {
    return {
      OR: [
        { user: { is: { pharmacyId: scope.pharmacyId } } },
        {
          items: {
            some: { medicine: { pharmacyId: scope.pharmacyId } },
          },
        },
      ],
    };
  }
  return { user: { is: { pharmacyId: scope.pharmacyId } } };
}

/**
 * Parameterized SQL predicate mirroring `saleScopeWhere` for aggregate
 * queries. The `pharmgo_sale` table must be aliased as `s`.
 */
export function saleScopeSql(
  user: CurrentUser,
  requestedPharmacyId?: bigint | null,
): Prisma.Sql {
  const scope = resolvePharmacyScope(user, requestedPharmacyId);
  if (scope.type === "all") return Prisma.sql`TRUE`;
  if (scope.type === "none") return Prisma.sql`FALSE`;
  const pid = scope.pharmacyId;
  if (isPharmacyStaffRole(user.role)) {
    return Prisma.sql`(
      EXISTS (
        SELECT 1 FROM pharmgo_user su
        WHERE su.id = s.user_id AND su.pharmacy_id = ${pid}
      )
      OR EXISTS (
        SELECT 1 FROM pharmgo_saleitem ssi
        JOIN pharmgo_medicine sm ON sm.id = ssi.medicine_id
        WHERE ssi.sale_id = s.id AND sm.pharmacy_id = ${pid}
      )
    )`;
  }
  return Prisma.sql`EXISTS (
    SELECT 1 FROM pharmgo_user su
    WHERE su.id = s.user_id AND su.pharmacy_id = ${pid}
  )`;
}

/**
 * Parameterized SQL predicate mirroring `medicineScopeWhere` for aggregate
 * queries. The `pharmgo_medicine` table must be aliased as `m`.
 */
export function medicineScopeSql(
  user: CurrentUser,
  requestedPharmacyId?: bigint | null,
): Prisma.Sql {
  const scope = resolvePharmacyScope(user, requestedPharmacyId);
  if (scope.type === "all") return Prisma.sql`TRUE`;
  if (scope.type === "none") return Prisma.sql`FALSE`;
  return Prisma.sql`m.pharmacy_id = ${scope.pharmacyId}`;
}
