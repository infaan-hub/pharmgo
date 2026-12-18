// Role-based access control (RBAC) & multi-portal routing policy shared by
// API routes, AuthProvider, Sidebar, Header, and pages.
//
// Portal layout:
// - Guest (no login): `/` (pharmacy picker linking to each pharmacy's own
//   login page), `/login/<pharmacyId>`, `/admin-admin/login`,
//   `/unauthorized`.
// - Admin (`admin`): ALL management pages live under `/admin/*`, including
//   user registration for `manager` and `dispenser`. Admins sign in only
//   at `/admin-admin/login`.
// - Manager (`manager`, Pharmacist-in-Charge): ALL manager pages live under
//   `/manager/*` — inventory, stock, medicines, POS, reports, prescriptions.
//   Managers sign in only at their own pharmacy's `/login/<pharmacyId>`.
// - Dispenser (`dispenser`, counter dispenser/cashier): ALL dispenser pages
//   live under `/dispenser/*` — POS (checkout, sales) and all medicines,
//   categories, and barcodes. Dispensers sign in only at their own
//   pharmacy's `/login/<id>` page.
// - Viewer (`viewer`): read-only exploration of overview and medicines.
//   Viewer accounts cannot sign in.

export const ALL_ROLES = [
  "admin",
  "manager",
  "dispenser",
  "viewer",
] as const;

/** Legacy role aliases accepted from older tokens/accounts. */
const ROLE_ALIASES: Record<string, string> = {
  pharmacist: "manager",
  marketmaster: "dispenser",
  cashier: "dispenser",
  customer: "viewer",
};

export const ADMIN_ROLES: readonly string[] = ["admin"];
export const MANAGER_PORTAL_ROLES: readonly string[] = ["manager"];
export const DISPENSER_PORTAL_ROLES: readonly string[] = ["dispenser"];
export const MANAGER_ROLES: readonly string[] = ["admin", "manager"];
export const INVENTORY_ROLES: readonly string[] = ["admin", "manager"];
export const PRODUCT_ROLES: readonly string[] = [
  "admin",
  "manager",
  "dispenser",
];
export const POS_ROLES: readonly string[] = ["admin", "manager", "dispenser"];
export const STAFF_ROLES: readonly string[] = ["admin", "manager", "dispenser"];
export const EXPLORE_ROLES: readonly string[] = [
  "admin",
  "manager",
  "dispenser",
  "viewer",
];
export const DASHBOARD_ROLES: readonly string[] = [
  "admin",
  "manager",
  "dispenser",
  "viewer",
];

/** Paths accessible without signing in. Login pages are matched by helpers below. */
export const PUBLIC_PATHS = ["/", "/stores", "/unauthorized"] as const;

/** Administrator sign-in page (admins only). */
export const ADMIN_LOGIN_PATH = "/admin-admin/login";

/** Pharmacy id segment of a pharmacy login path (`/login/<id>`), or null. */
export function pharmacyLoginPharmacyId(pathname: string): string | null {
  const match = pathname.match(/^\/login\/(\d+)\/?$/);
  const id = match?.[1];
  return id ?? null;
}

export function isPharmacyLoginPath(pathname: string): boolean {
  return pharmacyLoginPharmacyId(pathname) !== null;
}

export function isAdminLoginPath(pathname: string): boolean {
  return pathname === ADMIN_LOGIN_PATH || pathname.startsWith(`${ADMIN_LOGIN_PATH}/`);
}

/**
 * Sign-in page for an account: admins use the admin login; managers and
 * dispensers use their own pharmacy's login page. Viewer accounts (and
 * pharmacy staff with no pharmacy assigned) have no sign-in page and land
 * on the pharmacy picker at `/`.
 */
export function loginPathForRole(
  role: string | null | undefined,
  pharmacyId?: string | bigint | null,
): string {
  const normalized = normalizeRole(role);
  if (normalized === "admin") return ADMIN_LOGIN_PATH;
  if (
    (normalized === "manager" || normalized === "dispenser") &&
    pharmacyId !== null &&
    pharmacyId !== undefined &&
    pharmacyId !== ""
  ) {
    return `/login/${pharmacyId.toString()}`;
  }
  return "/";
}

/**
 * Where an unauthenticated visitor heading to `pathname` is sent to sign in:
 * admin pages go to the admin login; everything else goes to the pharmacy
 * picker at `/` (staff then pick their own pharmacy's login page).
 */
export function loginPathForPath(pathname: string): string {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return ADMIN_LOGIN_PATH;
  }
  return "/";
}

/** True when `role` may sign in through the administrator login page. */
export function canSignInAtAdminLogin(role: string | null | undefined): boolean {
  return normalizeRole(role) === "admin";
}

/**
 * True when an account may sign in through a specific pharmacy's login
 * page: managers and dispensers assigned to that pharmacy only.
 */
export function canSignInAtPharmacyLogin(
  role: string | null | undefined,
  userPharmacyId: bigint | string | null | undefined,
  pharmacyId: bigint | string,
): boolean {
  const normalized = normalizeRole(role);
  if (normalized !== "manager" && normalized !== "dispenser") return false;
  if (
    userPharmacyId === null ||
    userPharmacyId === undefined ||
    userPharmacyId === ""
  ) {
    return false;
  }
  return userPharmacyId.toString() === pharmacyId.toString();
}

export function normalizeRole(role: string | null | undefined): string {
  const normalized = (role ?? "").trim().toLowerCase();
  return ROLE_ALIASES[normalized] ?? normalized;
}

export function isAdminRole(role: string | null | undefined): boolean {
  return ADMIN_ROLES.includes(normalizeRole(role));
}

export function isDispenserRole(role: string | null | undefined): boolean {
  return normalizeRole(role) === "dispenser";
}

export function isManagerOnlyRole(role: string | null | undefined): boolean {
  return normalizeRole(role) === "manager";
}

export function isManagerRole(role: string | null | undefined): boolean {
  return MANAGER_ROLES.includes(normalizeRole(role));
}

export function isInventoryRole(role: string | null | undefined): boolean {
  return INVENTORY_ROLES.includes(normalizeRole(role));
}

export function isProductRole(role: string | null | undefined): boolean {
  return PRODUCT_ROLES.includes(normalizeRole(role));
}

export function isPosRole(role: string | null | undefined): boolean {
  return POS_ROLES.includes(normalizeRole(role));
}

export function isStaffRole(role: string | null | undefined): boolean {
  return STAFF_ROLES.includes(normalizeRole(role));
}

export function isExplorerRole(role: string | null | undefined): boolean {
  return EXPLORE_ROLES.includes(normalizeRole(role));
}

export function isPublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  if (isAdminLoginPath(pathname) || isPharmacyLoginPath(pathname)) return true;
  return PUBLIC_PATHS.some(
    (publicPath) =>
      publicPath !== "/" &&
      (pathname === publicPath || pathname.startsWith(`${publicPath}/`)),
  );
}

/** True for auth/status utility pages that render without app shell chrome. */
export function isAuthUtilityPath(pathname: string): boolean {
  return (
    isAdminLoginPath(pathname) ||
    isPharmacyLoginPath(pathname) ||
    pathname === "/unauthorized" ||
    pathname.startsWith("/unauthorized/")
  );
}

/** Default landing route after sign-in for each role. */
export function defaultHomeForRole(role: string | null | undefined): string {
  const normalized = normalizeRole(role);
  if (normalized === "admin") return "/admin";
  if (normalized === "manager") return "/manager";
  if (normalized === "dispenser") return "/dispenser";
  if (EXPLORE_ROLES.includes(normalized)) return "/dashboard";
  return "/";
}

const PORTAL_PREFIXES = ["/admin", "/manager", "/dispenser"] as const;

function isPortalPath(pathname: string): boolean {
  return PORTAL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Rewrite an operational route path into the active role's portal namespace.
 * - `admin`: `/dashboard` -> `/admin`, `/pos` -> `/admin/pos`, `/users` -> `/admin/users`
 * - `manager`: `/dashboard` -> `/manager`, `/stock` -> `/manager/stock/movements`, `/medicines` -> `/manager/medicines`
 * - `dispenser`: `/dashboard` -> `/dispenser`, `/medicines` -> `/dispenser/medicines`, `/pos` -> `/dispenser/pos`
 * - other roles: keep root operational routes as-is (e.g. `/dashboard`, `/pos`)
 */
export function portalHref(
  role: string | null | undefined,
  path: string,
): string {
  if (!path.startsWith("/")) return path;
  if (
    path === "/" ||
    isAdminLoginPath(path) ||
    isPharmacyLoginPath(path) ||
    path.startsWith("/unauthorized") ||
    isPortalPath(path)
  ) {
    return path;
  }

  if (isAdminRole(role)) {
    if (path === "/dashboard") return "/admin";
    if (path.startsWith("/dashboard?")) {
      return `/admin${path.slice("/dashboard".length)}`;
    }
    if (path === "/stock") return "/admin/stock/movements";
    return `/admin${path}`;
  }

  if (isManagerOnlyRole(role)) {
    if (path === "/dashboard") return "/manager";
    if (path.startsWith("/dashboard?")) {
      return `/manager${path.slice("/dashboard".length)}`;
    }
    if (path === "/stock") return "/manager/stock/movements";
    return `/manager${path}`;
  }

  if (isDispenserRole(role)) {
    if (path === "/dashboard") return "/dispenser";
    if (path.startsWith("/dashboard?")) {
      return `/dispenser${path.slice("/dashboard".length)}`;
    }
    return `/dispenser${path}`;
  }

  return path;
}

/**
 * If an administrator visits a non-`/admin/*` management route (like
 * `/dashboard`, `/pos`, `/users`, `/settings`), return its canonical
 * `/admin/...` path. Already-portal paths and auth utility pages are
 * left untouched.
 */
export function adminCanonicalRedirect(pathname: string): string | null {
  if (isPublicPath(pathname) || isPortalPath(pathname) || isAuthUtilityPath(pathname)) {
    return null;
  }
  if (pathname === "/dashboard" || pathname === "/dashboard/") {
    return "/admin";
  }
  if (pathname === "/stock" || pathname === "/stock/") {
    return "/admin/stock/movements";
  }
  return `/admin${pathname}`;
}

/**
 * If a Manager visits an allowed non-`/manager/*` operational route,
 * return its canonical `/manager/...` path.
 */
export function managerCanonicalRedirect(pathname: string): string | null {
  if (isPublicPath(pathname) || isPortalPath(pathname) || isAuthUtilityPath(pathname)) {
    return null;
  }
  if (!canAccessPath("manager", pathname)) return null;
  if (pathname === "/dashboard" || pathname === "/dashboard/") {
    return "/manager";
  }
  if (pathname === "/stock" || pathname === "/stock/") {
    return "/manager/stock/movements";
  }
  return `/manager${pathname}`;
}

/**
 * If a Dispenser visits an allowed non-`/dispenser/*` operational route,
 * return its canonical `/dispenser/...` path.
 */
export function dispenserCanonicalRedirect(pathname: string): string | null {
  if (isPublicPath(pathname) || isPortalPath(pathname) || isAuthUtilityPath(pathname)) {
    return null;
  }
  if (!canAccessPath("dispenser", pathname)) return null;
  if (pathname === "/dashboard" || pathname === "/dashboard/") {
    return "/dispenser";
  }
  return `/dispenser${pathname}`;
}

/** Allowed roles for an application pathname. Returns null for any signed-in user (or public). */
export function requiredRolesForPath(
  pathname: string,
): readonly string[] | null {
  if (isPublicPath(pathname)) return null;

  const managementPaths = [
    "/admin",
    "/manager",
    "/dispenser",
    "/users",
    "/settings",
    "/notification",
    "/pharmacies",
    "/management",
  ];

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return ADMIN_ROLES;
  }
  if (pathname === "/manager" || pathname.startsWith("/manager/")) {
    return MANAGER_PORTAL_ROLES;
  }
  if (pathname === "/dispenser" || pathname.startsWith("/dispenser/")) {
    return DISPENSER_PORTAL_ROLES;
  }

  if (
    managementPaths.some(
      (p) => pathname === p || pathname.startsWith(`${p}/`),
    ) &&
    !pathname.startsWith("/manager/") &&
    !pathname.startsWith("/dispenser/")
  ) {
    // /users, /settings (root), /pharmacies, /management are admin-only.
    // (/manager/setting and /dispenser/setting portal pages handled above.)
    if (
      pathname.startsWith("/users") ||
      pathname.startsWith("/pharmacies") ||
      pathname.startsWith("/management")
    ) {
      return ADMIN_ROLES;
    }
    if (pathname.startsWith("/settings")) return ADMIN_ROLES;
    if (pathname.startsWith("/notification")) return ADMIN_ROLES;
  }

  if (pathname === "/reports" || pathname.startsWith("/reports/")) {
    return MANAGER_ROLES;
  }

  if (pathname === "/stock" || pathname.startsWith("/stock/")) {
    return INVENTORY_ROLES;
  }

  if (pathname === "/prescriptions" || pathname.startsWith("/prescriptions/")) {
    return PRODUCT_ROLES;
  }

  if (
    pathname === "/pos" ||
    pathname.startsWith("/pos/") ||
    pathname === "/shopping-cart" ||
    pathname.startsWith("/shopping-cart/") ||
    pathname === "/sales" ||
    pathname.startsWith("/sales/") ||
    pathname === "/receipt" ||
    pathname.startsWith("/receipt/")
  ) {
    return POS_ROLES;
  }

  if (pathname === "/barcodes" || pathname.startsWith("/barcodes/")) {
    return PRODUCT_ROLES;
  }

  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    return DASHBOARD_ROLES;
  }

  if (
    pathname === "/medicines" ||
    pathname.startsWith("/medicines/") ||
    pathname === "/products" ||
    pathname.startsWith("/products/") ||
    pathname === "/categories" ||
    pathname.startsWith("/categories/")
  ) {
    return EXPLORE_ROLES;
  }

  return STAFF_ROLES;
}

export function canAccessPath(
  role: string | null | undefined,
  pathname: string,
): boolean {
  if (isPublicPath(pathname)) return true;
  const normalized = normalizeRole(role);
  if (!normalized) return false;
  const allowed = requiredRolesForPath(pathname);
  if (allowed === null) return true;
  return allowed.includes(normalized);
}

export function roleLabel(role: string | null | undefined): string {
  const normalized = normalizeRole(role);
  switch (normalized) {
    case "admin":
      return "Admin";
    case "manager":
      return "Pharmacy Manager";
    case "dispenser":
      return "Dispenser";
    case "viewer":
      return "Viewer";
    default:
      return normalized
        ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
        : "User";
  }
}

export function roleDescription(role: string | null | undefined): string {
  const normalized = normalizeRole(role);
  switch (normalized) {
    case "admin":
      return "Full system administration, cross-pharmacy supervision, staff accounts, and pharmacy subscriptions.";
    case "manager":
      return "Pharmacist-in-Charge: inventory, stock levels, medicines, POS, prescriptions, and reports for their pharmacy.";
    case "dispenser":
      return "Counter dispenser/cashier: POS checkout, sales, medicines, categories, and barcodes for their pharmacy.";
    case "viewer":
      return "Read-only access to overview and medicines. Viewer accounts cannot sign in.";
    default:
      return "Pharmacy staff account.";
  }
}
