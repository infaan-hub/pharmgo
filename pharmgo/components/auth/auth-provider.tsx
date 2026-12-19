"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { AuthUser } from "@/lib/api";
import {
  AUTH_CHANGE_EVENT,
  clearAccessToken,
  detectSessionClientKind,
  getAccessToken,
  markSessionEnded,
  rememberedLoginPharmacy,
  setAccessToken,
} from "@/lib/auth/client";
import {
  adminCanonicalRedirect,
  canAccessPath,
  defaultHomeForRole,
  dispenserCanonicalRedirect,
  isAdminRole,
  isDispenserRole,
  isManagerOnlyRole,
  isPharmacyLoginPath,
  isPublicPath,
  loginPathForPath,
  loginPathForRole,
  managerCanonicalRedirect,
} from "@/lib/auth/roles";
import { getSessionEndedDetail } from "@/lib/auth/session-ended";
import {
  ApiError,
  fetchMe,
  isSessionEndingError,
  logoutRequest,
  refreshSession,
} from "@/lib/api";
import { AppLoading } from "@/components/ui/app-loading";
import { BrandLogo } from "@/components/ui/brand-logo";
import { Button } from "@/components/ui/button";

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
  const [hydrateFailed, setHydrateFailed] = React.useState(false);
  // One-off post-logout redirect (e.g. background subscription expiry →
  // the staff member's own pharmacy login, not the root picker).
  const loginRedirectRef = React.useRef<string | null>(null);
  const lastRecheckRef = React.useRef(0);

  const hydrate = React.useCallback(async () => {
    const hadToken = Boolean(getAccessToken());
    setLoading(true);
    setHydrateFailed(false);
    try {
      const installedApp = detectSessionClientKind() === "app";

      if (installedApp) {
        // Installed apps always rotate once on launch so the server marks
        // the session as a long-lived sliding app session — even if the
        // cookie was first issued to a browser tab.
        const outcome = await refreshSession();
        if (outcome.status === "ok") {
          if (outcome.user) {
            setUser(outcome.user);
            return;
          }
          const { user: me } = await fetchMe();
          setUser(me);
          return;
        }
        if (outcome.status === "expired") {
          if (hadToken) markSessionEnded(outcome.detail);
          setUser(null);
          return;
        }
        // Temporary failure: fall back to an existing access token below.
        if (!getAccessToken()) {
          setHydrateFailed(true);
          return;
        }
      }

      const existingToken = getAccessToken();
      if (!existingToken) {
        const outcome = await refreshSession();
        if (outcome.status === "ok") {
          if (outcome.user) {
            setUser(outcome.user);
            return;
          }
        } else if (outcome.status === "expired") {
          if (hadToken) markSessionEnded(outcome.detail);
          setUser(null);
          return;
        } else {
          setHydrateFailed(true);
          return;
        }
      }
      const { user: me } = await fetchMe();
      setUser(me);
    } catch (err) {
      if (isSessionEndingError(err)) {
        if (hadToken) {
          markSessionEnded(
            getSessionEndedDetail(err instanceof ApiError ? err.message : ""),
          );
        }
        clearAccessToken();
        setUser(null);
      } else {
        // Network/5xx hiccup: never treat it as a sign-out. Keep the
        // cookie and stored token; the user can retry or come back online.
        setHydrateFailed(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Automatic retry when connectivity returns while the startup check failed.
  React.useEffect(() => {
    if (!hydrateFailed) return;
    const retry = () => void hydrate();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [hydrateFailed, hydrate]);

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
        // Only a definitive rejection ends the session. Offline/5xx/429
        // errors keep the current user and retry on the next check.
        if (!isSessionEndingError(err)) return;
        markSessionEnded(
          getSessionEndedDetail(err instanceof ApiError ? err.message : ""),
        );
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
    if (loading || hydrateFailed) return;

    if (isPublicPath(pathname)) {
      // Signed-in staff opening a sign-in page go to their portal home.
      // The picker (/stores) and landing (/) stay reachable.
      if (user && (pathname === "/admin-admin/login" || isPharmacyLoginPath(pathname))) {
        const home = defaultHomeForRole(user.role);
        if (home && home !== pathname) router.replace(home);
      }
      return;
    }

    if (!user) {
      const fallback = loginRedirectRef.current ?? loginPathForPath(pathname);
      loginRedirectRef.current = null;
      router.replace(fallback);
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
  }, [loading, hydrateFailed, pathname, router, user]);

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

  if (hydrateFailed && !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6 text-center shadow-card">
          <div className="flex justify-center">
            <BrandLogo size={48} />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">
              Can&apos;t reach PharmGo
            </p>
            <p className="text-xs leading-relaxed text-muted">
              Your session is still saved on this device. Check your
              connection and try again.
            </p>
          </div>
          <Button className="w-full" onClick={() => void hydrate()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
