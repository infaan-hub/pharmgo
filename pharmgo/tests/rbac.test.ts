import { describe, expect, it } from "vitest";
import {
  adminCanonicalRedirect,
  canAccessPath,
  canSignInAtAdminLogin,
  canSignInAtPharmacyLogin,
  defaultHomeForRole,
  dispenserCanonicalRedirect,
  isPharmacyLoginPath,
  loginPathForRole,
  managerCanonicalRedirect,
  portalHref,
} from "@/lib/auth/roles";

describe("portal routing", () => {
  it("lands each role on its portal home", () => {
    expect(defaultHomeForRole("admin")).toBe("/admin");
    expect(defaultHomeForRole("manager")).toBe("/manager");
    expect(defaultHomeForRole("dispenser")).toBe("/dispenser");
  });

  it("rewrites operational paths into the role portal", () => {
    expect(portalHref("admin", "/pos")).toBe("/admin/pos");
    expect(portalHref("admin", "/dashboard")).toBe("/admin");
    expect(portalHref("manager", "/stock")).toBe("/manager/stock/movements");
    expect(portalHref("manager", "/stock/movements")).toBe("/manager/stock/movements");
    expect(portalHref("dispenser", "/medicines")).toBe("/dispenser/medicines");
    expect(portalHref("viewer", "/medicines")).toBe("/medicines");
  });

  it("canonicalises legacy root visits per role", () => {
    expect(adminCanonicalRedirect("/pos")).toBe("/admin/pos");
    expect(adminCanonicalRedirect("/dashboard")).toBe("/admin");
    expect(adminCanonicalRedirect("/stock")).toBe("/admin/stock/movements");
    expect(managerCanonicalRedirect("/medicines")).toBe("/manager/medicines");
    expect(managerCanonicalRedirect("/stock")).toBe("/manager/stock/movements");
    expect(dispenserCanonicalRedirect("/pos")).toBe("/dispenser/pos");
    expect(dispenserCanonicalRedirect("/stock")).toBeNull(); // dispenser has no stock page
    expect(adminCanonicalRedirect("/admin/pos")).toBeNull();
  });
});

describe("path access matrix", () => {
  it("admin portal is admin-only", () => {
    expect(canAccessPath("admin", "/admin/users")).toBe(true);
    expect(canAccessPath("manager", "/admin/users")).toBe(false);
    expect(canAccessPath("dispenser", "/admin")).toBe(false);
  });

  it("manager portal is manager-only, dispenser portal dispenser-only", () => {
    expect(canAccessPath("manager", "/manager/reports")).toBe(true);
    expect(canAccessPath("dispenser", "/manager/reports")).toBe(false);
    expect(canAccessPath("dispenser", "/dispenser/pos")).toBe(true);
    expect(canAccessPath("manager", "/dispenser/pos")).toBe(false);
  });

  it("stock requires inventory roles; POS requires staff", () => {
    expect(canAccessPath("manager", "/stock")).toBe(true);
    expect(canAccessPath("dispenser", "/stock")).toBe(false);
    expect(canAccessPath("dispenser", "/pos")).toBe(true);
    expect(canAccessPath("viewer", "/pos")).toBe(false);
  });

  it("reports are manager/admin; viewer explores dashboard + medicines only", () => {
    expect(canAccessPath("manager", "/reports")).toBe(true);
    expect(canAccessPath("dispenser", "/reports")).toBe(false);
    expect(canAccessPath("viewer", "/dashboard")).toBe(true);
    expect(canAccessPath("viewer", "/medicines")).toBe(true);
    expect(canAccessPath("viewer", "/payments")).toBe(false);
  });

  it("public paths are always accessible", () => {
    expect(canAccessPath(null, "/")).toBe(true);
    expect(canAccessPath("viewer", "/login/12")).toBe(true);
    expect(isPharmacyLoginPath("/login/42")).toBe(true);
    expect(isPharmacyLoginPath("/login")).toBe(false);
  });
});

describe("sign-in scopes", () => {
  it("admin login is admin-only", () => {
    expect(canSignInAtAdminLogin("admin")).toBe(true);
    expect(canSignInAtAdminLogin("manager")).toBe(false);
  });

  it("pharmacy login requires assignment to that pharmacy", () => {
    expect(canSignInAtPharmacyLogin("manager", 7n, "7")).toBe(true);
    expect(canSignInAtPharmacyLogin("dispenser", 7n, 7n)).toBe(true);
    expect(canSignInAtPharmacyLogin("manager", 8n, "7")).toBe(false);
    expect(canSignInAtPharmacyLogin("admin", null, "7")).toBe(false);
    expect(canSignInAtPharmacyLogin("viewer", 7n, "7")).toBe(false);
  });

  it("loginPathForRole routes per role + assignment", () => {
    expect(loginPathForRole("admin")).toBe("/admin-admin/login");
    expect(loginPathForRole("manager", 9n)).toBe("/login/9");
    expect(loginPathForRole("dispenser")).toBe("/");
    expect(loginPathForRole("viewer", 9n)).toBe("/");
  });
});
