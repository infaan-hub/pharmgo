// Typed API client with JWT Bearer injection & single-flight auto-refresh.

"use client";

import {
  clearAccessToken,
  detectSessionClientKind,
  getAccessToken,
  setAccessToken,
} from "@/lib/auth/client";

export interface AuthUser {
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

export class ApiError extends Error {
  constructor(
    public message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function errorMessageFromBody(body: unknown, fallback: string): string {
  if (typeof body !== "object" || body === null) return fallback;
  const record = body as Record<string, unknown>;
  if (typeof record.detail === "string" && record.detail.trim()) {
    return record.detail;
  }
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  const messages: string[] = [];
  for (const [field, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") {
          messages.push(field === "detail" ? item : `${field}: ${item}`);
        }
      }
    } else if (typeof value === "string") {
      messages.push(`${field}: ${value}`);
    }
  }
  return messages.length > 0 ? messages.join(" ") : fallback;
}

// Single-flight refresh promise so concurrent 401s share one refresh call.
export type RefreshOutcome =
  | { status: "ok"; access: string; user?: AuthUser }
  | { status: "expired"; detail?: string }
  | { status: "unavailable"; message?: string };

let refreshInFlight: Promise<RefreshOutcome> | null = null;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postRefreshRequest(): Promise<Response> {
  return fetch(`/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ clientKind: detectSessionClientKind() }),
    cache: "no-store",
  });
}

async function readErrorDetail(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as {
      detail?: unknown;
      message?: unknown;
    };
    if (typeof body.detail === "string" && body.detail.trim()) {
      return body.detail;
    }
    if (typeof body.message === "string" && body.message.trim()) {
      return body.message;
    }
  } catch {
    // Non-JSON error body.
  }
  return undefined;
}

/**
 * Rotate the HttpOnly refresh cookie. Distinguishes a definitive end of the
 * session (401/403, or no session at all) from a temporary failure (offline,
 * 5xx, 429) so callers never sign a user out over a network hiccup.
 *
 * Also retries once or twice after a 401 so a context sharing cookies with
 * another tab/PWA window picks up the freshly rotated cookie instead of
 * treating the race as a logout.
 */
export function refreshSession(): Promise<RefreshOutcome> {
  if (typeof window === "undefined") {
    return Promise.resolve({ status: "expired" });
  }
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async (): Promise<RefreshOutcome> => {
    const transientDelays = [400, 900, 1600];
    const rotationDelays = [150, 350];
    let rotationRetries = 0;
    let transientRetries = 0;

    try {
      for (;;) {
        let res: Response;
        try {
          res = await postRefreshRequest();
        } catch {
          if (transientRetries < transientDelays.length) {
            await wait(transientDelays[transientRetries] ?? 400);
            transientRetries += 1;
            continue;
          }
          return {
            status: "unavailable",
            message:
              "Could not reach the server. Check your connection and try again.",
          };
        }

        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            access?: string | null;
            user?: AuthUser;
          } | null;
          if (!data?.access) {
            clearAccessToken();
            return { status: "expired" };
          }
          setAccessToken(data.access);
          return { status: "ok", access: data.access, user: data.user };
        }

        const detail = await readErrorDetail(res);

        if (res.status === 401) {
          // Rotation race with another tab/window sharing the cookie jar:
          // wait briefly and retry with the newer cookie.
          if (rotationRetries < rotationDelays.length) {
            await wait(rotationDelays[rotationRetries] ?? 150);
            rotationRetries += 1;
            continue;
          }
          clearAccessToken();
          return { status: "expired", detail };
        }

        if (res.status === 403) {
          clearAccessToken();
          return { status: "expired", detail };
        }

        const transientStatus =
          res.status >= 500 || res.status === 408 || res.status === 429;
        if (transientStatus && transientRetries < transientDelays.length) {
          await wait(transientDelays[transientRetries] ?? 400);
          transientRetries += 1;
          continue;
        }
        return {
          status: "unavailable",
          message: detail || `Server error (${res.status}).`,
        };
      }
    } catch {
      return { status: "unavailable" };
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function refreshAccessToken(): Promise<{
  access: string;
  user?: AuthUser;
} | null> {
  const outcome = await refreshSession();
  if (outcome.status === "ok") {
    return { access: outcome.access, user: outcome.user };
  }
  return null;
}

interface RequestConfig extends RequestInit {
  skipAuth?: boolean;
  _retried?: boolean;
  bypassCache?: boolean;
}

const GET_CACHE_TTL_MS = 8_000;
const GET_CACHE_MAX_ENTRIES = 150;
const getResponseCache = new Map<string, { expiresAt: number; data: unknown }>();
const getInFlight = new Map<string, Promise<unknown>>();

function writeGetCache(path: string, data: unknown): void {
  if (getResponseCache.has(path)) {
    getResponseCache.delete(path);
  } else if (getResponseCache.size >= GET_CACHE_MAX_ENTRIES) {
    const oldest = getResponseCache.keys().next().value;
    if (oldest !== undefined) getResponseCache.delete(oldest);
  }
  getResponseCache.set(path, {
    expiresAt: Date.now() + GET_CACHE_TTL_MS,
    data,
  });
}
// Bumped on every write so a GET that started before the write can never
// repopulate the cache with pre-write data when it resolves later.
let cacheEpoch = 0;

export function invalidateApiCache(): void {
  cacheEpoch += 1;
  getResponseCache.clear();
  getInFlight.clear();
}

async function performRequest<T>(
  path: string,
  init: RequestConfig = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (!init.skipAuth) {
    const token = getAccessToken();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const res = await fetch(path, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers,
  });

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const message = errorMessageFromBody(
      body,
      `Request failed (HTTP ${res.status}).`,
    );
    throw new ApiError(message, res.status, body);
  }
  return body as T;
}

async function performWithAuthRetry<T>(
  path: string,
  init: RequestConfig,
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const isWrite = method !== "GET" && method !== "HEAD";
  try {
    const data = await performRequest<T>(path, init);
    if (isWrite) invalidateApiCache();
    return data;
  } catch (err) {
    // One silent refresh + retry on an expired access token.
    const isAuthPath =
      path.startsWith("/api/auth/login") ||
      path.startsWith("/api/auth/admin-login") ||
      path.startsWith("/api/auth/refresh");
    if (
      !init.skipAuth &&
      !init._retried &&
      !isAuthPath &&
      err instanceof ApiError &&
      err.status === 401
    ) {
      const outcome = await refreshSession();
      if (outcome.status === "ok") {
        const data = await performRequest<T>(path, {
          ...init,
          _retried: true,
        });
        if (isWrite) invalidateApiCache();
        return data;
      }
      if (outcome.status === "unavailable") {
        // A temporary network/server failure is not a sign-out; surface it
        // as retryable and keep the local credentials in place.
        throw new ApiError(
          outcome.message ||
            "Could not reach the server. Check your connection and try again.",
          503,
        );
      }
      if (outcome.detail) {
        throw new ApiError(outcome.detail, 401, err.body);
      }
    }
    throw err;
  }
}

async function request<T>(path: string, init: RequestConfig = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();

  if (method === "GET") {
    if (!init.bypassCache) {
      const cached = getResponseCache.get(path);
      if (cached && cached.expiresAt > Date.now()) {
        // Refresh recency for bounded eviction.
        getResponseCache.delete(path);
        getResponseCache.set(path, cached);
        return cached.data as T;
      }
    }
    // Coalesce concurrent GETs for the same path even when a caller asks to
    // bypass the response cache: both still receive one fresh network result.
    const inFlight = getInFlight.get(path);
    if (inFlight) return inFlight as Promise<T>;
    const epochAtStart = cacheEpoch;
    const shouldCache = !init.bypassCache;
    let promise: Promise<T> | null = null;
    promise = (async () => {
      try {
        const data = await performWithAuthRetry<T>(path, init);
        if (shouldCache && epochAtStart === cacheEpoch) {
          writeGetCache(path, data);
        }
        return data;
      } finally {
        if (getInFlight.get(path) === promise) getInFlight.delete(path);
      }
    })();
    getInFlight.set(path, promise);
    return promise;
  }

  return performWithAuthRetry<T>(path, init);
}

export function apiGet<T>(path: string, init?: RequestConfig): Promise<T> {
  return request<T>(path, { ...init, method: "GET" });
}

export function apiPost<T>(
  path: string,
  body?: unknown,
  init?: RequestConfig,
): Promise<T> {
  return request<T>(path, {
    ...init,
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** POST a multipart form through the shared auth, refresh, and cache flow. */
export function apiUpload<T>(
  path: string,
  body: FormData,
  init?: RequestConfig,
): Promise<T> {
  return request<T>(path, { ...init, method: "POST", body });
}

export function apiPut<T>(
  path: string,
  body?: unknown,
  init?: RequestConfig,
): Promise<T> {
  return request<T>(path, {
    ...init,
    method: "PUT",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiPatch<T>(
  path: string,
  body?: unknown,
  init?: RequestConfig,
): Promise<T> {
  return request<T>(path, {
    ...init,
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiDelete<T>(path: string, init?: RequestConfig): Promise<T> {
  return request<T>(path, { ...init, method: "DELETE" });
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}

/** Error text prefixed with the HTTP status when one is known. */
export function errorMessageWithStatus(err: unknown): string {
  if (err instanceof ApiError) {
    return `HTTP ${err.status} · ${err.message}`;
  }
  return errorMessage(err);
}

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

/** True only for definitive authentication/authorization rejections —
 *  never for network failures, 429s or 5xx errors. */
export function isSessionEndingError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.status === 403);
}

// ---------------------------------------------------------------------------
// Auth endpoints
// ---------------------------------------------------------------------------

export interface LoginResponse {
  access: string;
  refresh?: string;
  user: AuthUser;
}

interface LoginRequestBody {
  identifier: string;
  password: string;
  pharmacyId?: string;
  deviceId?: string;
  clientKind?: string;
}

export async function loginRequest(body: LoginRequestBody): Promise<LoginResponse> {
  const data = await apiPost<LoginResponse>("/api/auth/login/", body, {
    skipAuth: true,
  });
  if (data.access) setAccessToken(data.access);
  invalidateApiCache();
  return data;
}

export async function adminLoginRequest(
  body: Omit<LoginRequestBody, "pharmacyId">,
): Promise<LoginResponse> {
  const data = await apiPost<LoginResponse>("/api/auth/admin-login/", body, {
    skipAuth: true,
  });
  if (data.access) setAccessToken(data.access);
  invalidateApiCache();
  return data;
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiPost("/api/auth/logout/", {}, { skipAuth: true });
  } catch {
    // best-effort: local session is cleared regardless
  }
  clearAccessToken();
  invalidateApiCache();
}

export async function fetchMe(): Promise<{ user: AuthUser }> {
  return apiGet<{ user: AuthUser }>("/api/auth/me/", { bypassCache: true });
}

export async function updateMe(body: Record<string, unknown>): Promise<{ user: AuthUser }> {
  return apiPatch<{ user: AuthUser }>("/api/auth/me/", body);
}

export async function changePasswordRequest(body: {
  current_password: string;
  new_password: string;
  new_password_confirm: string;
}): Promise<{ detail: string }> {
  return apiPost<{ detail: string }>("/api/auth/change-password/", body);
}
