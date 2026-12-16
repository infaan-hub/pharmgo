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
let refreshInFlight: Promise<{ access: string; user?: AuthUser } | null> | null =
  null;

export async function refreshAccessToken(): Promise<{
  access: string;
  user?: AuthUser;
} | null> {
  if (typeof window === "undefined") return null;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ clientKind: detectSessionClientKind() }),
        cache: "no-store",
      });
      if (!res.ok) {
        clearAccessToken();
        return null;
      }
      const data = (await res.json()) as { access?: string; user?: AuthUser };
      if (!data.access) {
        clearAccessToken();
        return null;
      }
      setAccessToken(data.access);
      return { access: data.access, user: data.user };
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

interface RequestConfig extends RequestInit {
  skipAuth?: boolean;
  _retried?: boolean;
  bypassCache?: boolean;
}

const GET_CACHE_TTL_MS = 8_000;
const getResponseCache = new Map<string, { expiresAt: number; data: unknown }>();
const getInFlight = new Map<string, Promise<unknown>>();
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

async function request<T>(path: string, init: RequestConfig = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const isWrite = method !== "GET" && method !== "HEAD";

  if (method === "GET" && !init.bypassCache) {
    const cached = getResponseCache.get(path);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    const inFlight = getInFlight.get(path);
    if (inFlight) return inFlight as Promise<T>;
    const epochAtStart = cacheEpoch;
    const promise = (async () => {
      try {
        const data = await performRequest<T>(path, init);
        if (epochAtStart === cacheEpoch) {
          getResponseCache.set(path, {
            expiresAt: Date.now() + GET_CACHE_TTL_MS,
            data,
          });
        }
        return data;
      } finally {
        getInFlight.delete(path);
      }
    })();
    getInFlight.set(path, promise);
    return promise;
  }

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
      const refreshed = await refreshAccessToken();
      if (refreshed?.access) {
        return request<T>(path, { ...init, _retried: true });
      }
    }
    throw err;
  }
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
