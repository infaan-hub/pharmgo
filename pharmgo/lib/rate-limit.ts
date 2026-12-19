// Sign-in abuse controls.
// - Per-IP: too many recent failures block further attempts (HTTP 429).
// - Per-account: persisted lockout after ACCOUNT_LOCKOUT_MAX_FAILURES
//   consecutive failures, until an administrator unblocks the account
//   (enforced in services/auth.service.ts via User.loginLockedAt).

export const ACCOUNT_LOCKOUT_MAX_FAILURES = 10;
export const LOGIN_RATE_LIMIT_IP_MAX_FAILURES = 30;
export const LOGIN_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

const failuresByIp = new Map<string, number[]>();

function prune(ip: string, now: number): number[] {
  const cutoff = now - LOGIN_RATE_LIMIT_WINDOW_MS;
  if (failuresByIp.size > 500) {
    for (const [key, times] of failuresByIp) {
      if (!times.some((t) => t > cutoff)) failuresByIp.delete(key);
    }
  }
  const recent = (failuresByIp.get(ip) ?? []).filter((t) => t > cutoff);
  if (recent.length === 0) failuresByIp.delete(ip);
  else failuresByIp.set(ip, recent);
  return recent;
}

export interface LoginRateLimitDecision {
  blocked: boolean;
  retryAfterSeconds: number;
}

export function checkLoginRateLimit(
  ip: string | null | undefined,
  now = Date.now(),
): LoginRateLimitDecision {
  if (!ip) return { blocked: false, retryAfterSeconds: 0 };
  const recent = prune(ip, now);
  if (recent.length < LOGIN_RATE_LIMIT_IP_MAX_FAILURES) {
    return { blocked: false, retryAfterSeconds: 0 };
  }
  const oldest = recent[0] ?? now;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((oldest + LOGIN_RATE_LIMIT_WINDOW_MS - now) / 1000),
  );
  return { blocked: true, retryAfterSeconds };
}

export function recordLoginFailure(
  ip: string | null | undefined,
  now = Date.now(),
): void {
  if (!ip) return;
  const recent = prune(ip, now);
  recent.push(now);
  failuresByIp.set(ip, recent);
}

export function clearLoginFailures(ip: string | null | undefined): void {
  if (!ip) return;
  failuresByIp.delete(ip);
}

/** Test hook: forget every tracked failure. */
export function resetLoginRateLimit(): void {
  failuresByIp.clear();
}

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export function extractClientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || null;
}
