// Pharmacy registry helpers (admin workflow).
//
// A pharmacy carries a fixed staff roster: at most 2 manager accounts and
// 3 dispenser accounts (active accounts count toward the limit). The
// limits are enforced here so the user-create and user-update routes share
// one implementation.

import { prisma } from "@/lib/db";
import { normalizeRole } from "@/lib/auth/roles";

export const PHARMACY_MANAGER_LIMIT = 2;
export const PHARMACY_DISPENSER_LIMIT = 3;

export function pharmacyLimitForRole(role: string): number | null {
  const normalized = normalizeRole(role);
  if (normalized === "manager") return PHARMACY_MANAGER_LIMIT;
  if (normalized === "dispenser") return PHARMACY_DISPENSER_LIMIT;
  return null;
}

/** Parse an untrusted pharmacy id: null = absent, undefined = invalid. */
export function parsePharmacyId(raw: unknown): bigint | null | undefined {
  if (raw === undefined || raw === null || raw === "") return null;
  const text = typeof raw === "string" ? raw.trim() : String(raw);
  if (!/^\d+$/.test(text)) return undefined;
  const parsed = BigInt(text);
  return parsed > 0n ? parsed : undefined;
}

export async function countActivePharmacyUsers(
  pharmacyId: bigint,
  role: string,
  excludeUserId?: bigint,
): Promise<number> {
  return prisma.user.count({
    where: {
      pharmacyId,
      role: normalizeRole(role) as never,
      isActive: true,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
  });
}

export interface PharmacySeatCounts {
  managers: number;
  dispensers: number;
}

export async function pharmacySeatCounts(
  pharmacyId: bigint,
): Promise<PharmacySeatCounts> {
  const counts = await pharmacySeatCountsBulk([pharmacyId]);
  return counts.get(pharmacyId.toString()) ?? { managers: 0, dispensers: 0 };
}

/**
 * Seat counts for many pharmacies in one grouped query (avoids per-pharmacy
 * N+1 counts in the admin list and summary endpoints).
 */
export async function pharmacySeatCountsBulk(
  pharmacyIds?: bigint[],
): Promise<Map<string, PharmacySeatCounts>> {
  const out = new Map<string, PharmacySeatCounts>();
  if (pharmacyIds && pharmacyIds.length === 0) return out;

  const rows = await prisma.user.groupBy({
    by: ["pharmacyId", "role"],
    where: {
      isActive: true,
      role: { in: ["manager", "dispenser"] as never },
      ...(pharmacyIds ? { pharmacyId: { in: pharmacyIds } } : {}),
    },
    _count: { _all: true },
  });
  for (const row of rows) {
    if (row.pharmacyId === null) continue;
    const key = row.pharmacyId.toString();
    const counts = out.get(key) ?? { managers: 0, dispensers: 0 };
    if (normalizeRole(row.role) === "manager") {
      counts.managers += row._count._all;
    } else if (normalizeRole(row.role) === "dispenser") {
      counts.dispensers += row._count._all;
    }
    out.set(key, counts);
  }
  return out;
}

/** Returns an error message when assigning `role` would exceed the seat limit. */
export async function pharmacySeatError(
  pharmacyId: bigint,
  role: string,
  excludeUserId?: bigint,
): Promise<string | null> {
  const limit = pharmacyLimitForRole(role);
  if (limit === null) {
    return "Only manager and dispenser accounts can be assigned to a pharmacy.";
  }
  const count = await countActivePharmacyUsers(
    pharmacyId,
    role,
    excludeUserId,
  );
  if (count >= limit) {
    const label = normalizeRole(role) === "manager" ? "manager" : "dispenser";
    return `This pharmacy already has the maximum of ${limit} active ${label} accounts.`;
  }
  return null;
}

export interface PharmacyDTO {
  id: string;
  name: string;
  location: string;
  phone: string;
  licence_number: string;
  licence_expiry_date: string | null;
  image_available: boolean;
  image_url: string | null;
  subscription: {
    start_at: string | null;
    end_at: string | null;
    bonus_days: number;
  };
  seats?: PharmacySeatCounts & {
    manager_limit: number;
    dispenser_limit: number;
  };
  created_at: string;
  updated_at: string;
}

export function serializePharmacy(
  pharmacy: {
    id: bigint;
    name: string;
    location: string;
    phone: string;
    licenceNumber: string;
    licenceExpiryDate: Date | null;
    imageName: string;
    imageContentType: string;
    imageData?: Uint8Array | Buffer | null;
    subscriptionStartAt: Date | null;
    subscriptionEndAt: Date | null;
    subscriptionBonusDays: number;
    createdAt: Date;
    updatedAt: Date;
  },
  seats?: PharmacySeatCounts,
): PharmacyDTO {
  const hasImage = Boolean(
    pharmacy.imageName ||
      pharmacy.imageContentType ||
      (pharmacy.imageData && pharmacy.imageData.length > 0),
  );
  return {
    id: pharmacy.id.toString(),
    name: pharmacy.name,
    location: pharmacy.location,
    phone: pharmacy.phone,
    licence_number: pharmacy.licenceNumber,
    licence_expiry_date: pharmacy.licenceExpiryDate?.toISOString() ?? null,
    image_available: hasImage,
    image_url: hasImage
      ? `/api/pharmacies/${pharmacy.id.toString()}/image?v=${pharmacy.updatedAt.getTime()}`
      : null,
    subscription: {
      start_at: pharmacy.subscriptionStartAt?.toISOString() ?? null,
      end_at: pharmacy.subscriptionEndAt?.toISOString() ?? null,
      bonus_days: pharmacy.subscriptionBonusDays,
    },
    ...(seats
      ? {
          seats: {
            ...seats,
            manager_limit: PHARMACY_MANAGER_LIMIT,
            dispenser_limit: PHARMACY_DISPENSER_LIMIT,
          },
        }
      : {}),
    created_at: pharmacy.createdAt.toISOString(),
    updated_at: pharmacy.updatedAt.toISOString(),
  };
}

/** Public (unauthenticated picker/login) shape: no subscription/seat data. */
export function serializePublicPharmacy(pharmacy: {
  id: bigint;
  name: string;
  location: string;
  phone: string;
  imageName: string;
  imageContentType: string;
  updatedAt: Date;
}): {
  id: string;
  name: string;
  location: string;
  phone: string;
  image_available: boolean;
  image_url: string | null;
} {
  const hasImage = Boolean(pharmacy.imageName || pharmacy.imageContentType);
  return {
    id: pharmacy.id.toString(),
    name: pharmacy.name,
    location: pharmacy.location,
    phone: pharmacy.phone,
    image_available: hasImage,
    image_url: hasImage
      ? `/api/pharmacies/${pharmacy.id.toString()}/image?v=${pharmacy.updatedAt.getTime()}`
      : null,
  };
}
