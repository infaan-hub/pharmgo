"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthUser } from "@/lib/api";
import {
  AUTH_CHANGE_EVENT,
  clearAccessToken,
  getAccessToken,
  markSessionEnded,
  rememberedLoginPharmacy,
  setAccessToken,
} from "@/lib/auth/client";
import {
  adminCanonicalRedirect,
  canAccessPath,
  dispenserCanonicalRedirect,
  isAdminRole,
  isDispenserRole,
  isManagerOnlyRole,
  isPublicPath,
  loginPathForPath,
  loginPathForRole,
  managerCanonicalRedirect,
} from "@/lib/auth/roles";
import {
  ApiError,
  fetchMe,
  logoutRequest,
  refreshAccessToken,
} from "@/lib/api";
import { AppLoading } from "@/components/ui/app-loading";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  setSession: (accessToken: string, user: AuthUser) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

// Background subscription/lock re-check cadence while signed in.
const RECHECK_MS = 12 * 60 * 60 * 1000;
const RESUME_RECHECK_MIN_MS = 60_000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  // One-off post-logout redirect (e.g. background subscription expiry →
  // the staff member's own pharmacy login, not the root picker).
  const loginRedirectRef = React.useRef<string | null>(null);
  const lastRecheckRef = React.useRef(0);

  const hydrate = React.useCallback(async () => {
    const hadToken = Boolean(getAccessToken());
    try {
      const existingToken = getAccessToken();
      if (!existingToken) {
        const refreshed = await refreshAccessToken();
        if (!refreshed?.access) {
          setUser(null);
          return;
        }
        if (refreshed.user) {
          setUser(refreshed.user);
          return;
        }
      }
      const { user: me } = await fetchMe();
      setUser(me);
    } catch (err) {
      if (hadToken) {
        const detailText = err instanceof ApiError ? err.message : "";
        const detail =
          detailText.toLowerCase().includes("subscription") ||
          detailText.toLowerCase().includes("locked") ||
          detailText.toLowerCase().includes("disabled") ||
          detailText.toLowerCase().includes("role has changed")
            ? detailText
            : undefined;
        markSessionEnded(detail);
      }
      clearAccessToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Keep other tabs/components in sync when the token changes.
  React.useEffect(() => {
    const onChange = () => {
      if (!getAccessToken()) setUser(null);
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onChange);
  }, []);

  // Periodic + on-resume session re-validation (subscription lapse,
  // lockout, role change) — mirrors the marketplace background sweeps.
  React.useEffect(() => {
    if (!user) return;
    lastRecheckRef.current = Date.now();
    const recheck = async () => {
      lastRecheckRef.current = Date.now();
      try {
        const { user: me } = await fetchMe();
        setUser(me);
      } catch (err) {
        const detailText = err instanceof ApiError ? err.message : "";
        const detail =
          detailText.toLowerCase().includes("subscription") ||
          detailText.toLowerCase().includes("locked") ||
          detailText.toLowerCase().includes("disabled")
            ? detailText
            : undefined;
        markSessionEnded(detail);
        loginRedirectRef.current = loginPathForRole(
          user.role,
          user.pharmacy_id ?? undefined,
        );
        clearAccessToken();
        setUser(null);
      }
    };
    const interval = window.setInterval(() => void recheck(), RECHECK_MS);
    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRecheckRef.current > RESUME_RECHECK_MIN_MS
      ) {
        void recheck();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  const setSession = React.useCallback(
    (accessToken: string, nextUser: AuthUser) => {
      setAccessToken(accessToken);
      setUser(nextUser);
      setLoading(false);
    },
    [],
  );

  const refreshUser = React.useCallback(async () => {
    try {
      const { user: me } = await fetchMe();
      setUser(me);
    } catch {
      // keep current user on transient failures
    }
  }, []);

  const logout = React.useCallback(async () => {
    const redirectTo =
      loginRedirectRef.current ??
      (user
        ? loginPathForRole(
            user.role,
            user.pharmacy_id ?? rememberedLoginPharmacy() ?? undefined,
          )
        : null);
    loginRedirectRef.current = null;
    await logoutRequest();
    setUser(null);
    router.replace(redirectTo ?? "/");
  }, [router, user]);

  // Routing guard (client-side; APIs enforce server-side).
  React.useEffect(() => {
    if (loading) return;

    if (isPublicPath(pathname)) {
      // Signed-in staff on a public entry page go to their portal home,
      // except the picker which stays reachable for store switching.
      if (user && pathname !== "/" && !pathname.startsWith("/login/")) {
        const home =
          pathname === "/admin-admin/login"
            ? "/admin"
            : loginPathForRole(user.role, user.pharmacy_id ?? undefined);
        if (home && home !== pathname) router.replace(home);
      }
      return;
    }

    if (!user) {
      router.replace(loginPathForPath(pathname));
      return;
    }

    const role = user.role;
    let canonical: string | null = null;
    if (isAdminRole(role)) canonical = adminCanonicalRedirect(pathname);
    else if (isManagerOnlyRole(role)) canonical = managerCanonicalRedirect(pathname);
    else if (isDispenserRole(role)) canonical = dispenserCanonicalRedirect(pathname);
    if (canonical && canonical !== pathname) {
      router.replace(canonical);
      return;
    }

    if (!canAccessPath(role, pathname)) {
      router.replace("/unauthorized");
    }
  }, [loading, pathname, router, user]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      setSession,
      refreshUser,
      logout,
    }),
    [user, loading, setSession, refreshUser, logout],
  );

  if (loading) {
    return <AppLoading />;
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
