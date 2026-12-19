"use client";

import { clearProtectedImageCache } from "@/lib/protected-image-cache";

// Client-side token/session storage. The access token lives in
// sessionStorage (per-tab, cleared on close); the refresh token is an
// HttpOnly cookie handled entirely by the server.

export const AUTH_CHANGE_EVENT = "pharmgo-auth-change";
const ACCESS_TOKEN_KEY = "pharmgo_access_token";
const DEVICE_ID_KEY = "pharmgo_device_id";
const SESSION_ENDED_KEY = "pharmgo_session_ended";
const LOGIN_PHARMACY_KEY = "pharmgo_login_pharmacy";

function notify() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
  } catch {
    // storage unavailable (private mode) — session simply won't persist
  }
  notify();
}

export function clearAccessToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    // ignore
  }
  clearProtectedImageCache();
  notify();
}

/** Stable per-browser device id (new-device sign-in alerts). */
export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server";
  try {
    let id = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "unknown-device";
  }
}

/** True when running as an installed/home-screen app rather than a browser
 *  tab. Checks iOS's `navigator.standalone` flag (reliable on every iOS
 *  version) and the display-mode media queries Android/desktop Chrome/Edge
 *  use for installed PWAs — including `minimal-ui`/`window-controls-overlay`
 *  so installs created while those modes were declared still count. */
export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  if (
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
    true
  ) {
    return true;
  }
  try {
    const installedModes = [
      "(display-mode: standalone)",
      "(display-mode: minimal-ui)",
      "(display-mode: window-controls-overlay)",
    ];
    if (installedModes.some((query) => window.matchMedia?.(query)?.matches)) {
      return true;
    }
  } catch {
    // Very old browsers without display-mode support.
  }
  // Android Trusted Web Activity wrapper.
  try {
    if (document.referrer.startsWith("android-app://")) return true;
  } catch {
    // ignore
  }
  return false;
}

/** "app" when running as an installed PWA (standalone display mode),
 *  otherwise "browser" (3-hour idle session). */
export function detectSessionClientKind(): "app" | "browser" {
  if (typeof window === "undefined") return "browser";
  return isInstalledApp() ? "app" : "browser";
}

/** Remember why a previous session ended so the sign-in page can explain
 *  (account disabled/locked, role change, subscription lapsed, …). */
export function markSessionEnded(detail?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      SESSION_ENDED_KEY,
      detail?.trim() || "Your session has ended. Please sign in again.",
    );
  } catch {
    // ignore
  }
}

export function consumeSessionEndedMessage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const message = window.sessionStorage.getItem(SESSION_ENDED_KEY);
    if (message) window.sessionStorage.removeItem(SESSION_ENDED_KEY);
    return message;
  } catch {
    return null;
  }
}

/** Remember the pharmacy login page (/login/:id) last used, so the
 *  installed app can reopen it and sign-out returns to it. */
export function rememberLoginPharmacy(id: string): void {
  if (typeof window === "undefined") return;
  if (!/^\d+$/.test(id)) return;
  try {
    window.localStorage.setItem(LOGIN_PHARMACY_KEY, id);
  } catch {
    // storage unavailable — the app just starts at the root instead
  }
}

export function rememberedLoginPharmacy(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = window.localStorage.getItem(LOGIN_PHARMACY_KEY);
    return id && /^\d+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
