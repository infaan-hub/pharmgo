import { describe, expect, it } from "vitest";
import {
  canAccessMedicine,
  canAccessSale,
  canManageCategory,
  categoryListWhere,
  medicineScopeWhere,
  pharmacyAssignmentError,
  resolvePharmacyScope,
  saleScopeWhere,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";

function user(partial: Partial<CurrentUser>): CurrentUser {
  return {
    id: 1n,
    username: "staff",
    email: "staff@pharmgo.local",
    fullName: "Staff Member",
    phone: "+255700000000",
    address: null,
    role: "dispenser",
    isActive: true,
    pharmacyId: 7n,
    ...partial,
  };
}

describe("pharmacy scope resolution", () => {
  it("forces pharmacy staff to their own pharmacy, ignoring requests", () => {
    const staff = user({ role: "manager", pharmacyId: 7n });
    expect(resolvePharmacyScope(staff, 99n)).toEqual({
      type: "pharmacy",
      pharmacyId: 7n,
    });
    expect(medicineScopeWhere(staff, 99n)).toEqual({ pharmacyId: 7n });
  });

  it("unassigned staff get an impossible scope", () => {
    const staff = user({ pharmacyId: null });
    expect(resolvePharmacyScope(staff)).toEqual({ type: "none" });
    expect(medicineScopeWhere(staff)).toEqual({ id: { in: [] } });
  });

  it("admins are platform-wide unless scoped", () => {
    const admin = user({ role: "admin", pharmacyId: null });
    expect(resolvePharmacyScope(admin)).toEqual({ type: "all" });
    expect(resolvePharmacyScope(admin, 3n)).toEqual({
      type: "pharmacy",
      pharmacyId: 3n,
    });
    expect(medicineScopeWhere(admin)).toEqual({});
  });
});

describe("medicine & category access", () => {
  const staff7 = user({ pharmacyId: 7n });
  const staff8 = user({ pharmacyId: 8n });
  const admin = user({ role: "admin", pharmacyId: null });

  it("staff can only access their own pharmacy's medicines", () => {
    expect(canAccessMedicine(staff7, 7n)).toBe(true);
    expect(canAccessMedicine(staff8, 7n)).toBe(false);
    expect(canAccessMedicine(staff7, null)).toBe(false);
    expect(canAccessMedicine(admin, 7n)).toBe(true);
    expect(canAccessMedicine(admin, null)).toBe(true);
  });

  it("category lists include own + shared platform categories for staff", () => {
    expect(categoryListWhere(staff7)).toEqual({
      OR: [{ pharmacyId: 7n }, { pharmacyId: null }],
    });
    expect(categoryListWhere(admin)).toEqual({});
  });

  it("only pharmacy owners (or admins) manage categories", () => {
    expect(canManageCategory(staff7, 7n)).toBe(true);
    expect(canManageCategory(staff7, 8n)).toBe(false);
    expect(canManageCategory(staff7, null)).toBe(false);
    expect(canManageCategory(admin, null)).toBe(true);
  });
});

describe("sale access", () => {
  const staff7 = user({ id: 5n, pharmacyId: 7n });
  const staff8 = user({ id: 6n, pharmacyId: 8n });
  const admin = user({ role: "admin", pharmacyId: null });

  it("staff see sales they rung up or containing their medicines", () => {
    expect(canAccessSale(staff7, { userPharmacyId: 7n, itemPharmacyIds: [] })).toBe(true);
    expect(canAccessSale(staff7, { userPharmacyId: 8n, itemPharmacyIds: [7n] })).toBe(true);
    expect(canAccessSale(staff8, { userPharmacyId: 9n, itemPharmacyIds: [7n] })).toBe(false);
    expect(canAccessSale(admin, { userPharmacyId: 8n, itemPharmacyIds: [] })).toBe(true);
  });

  it("saleScopeWhere matches the same rule for staff", () => {
    const where = saleScopeWhere(staff7);
    expect(where.OR?.length).toBe(2);
    expect(where.OR?.[1]).toEqual({
      items: { some: { medicine: { pharmacyId: 7n } } },
    });
  });
});

describe("assignment invariant", () => {
  it("staff roles require a pharmacy; other roles forbid one", () => {
    expect(pharmacyAssignmentError("manager", null)).toMatch(/assigned/);
    expect(pharmacyAssignmentError("dispenser", 7n)).toBeNull();
    expect(pharmacyAssignmentError("admin", 7n)).toMatch(/Only manager/);
    expect(pharmacyAssignmentError("viewer", null)).toBeNull();
  });
});
