import { afterEach, describe, expect, it } from "vitest";
import {
  ACCOUNT_LOCKOUT_MAX_FAILURES,
  LOGIN_RATE_LIMIT_IP_MAX_FAILURES,
  LOGIN_RATE_LIMIT_WINDOW_MS,
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  resetLoginRateLimit,
} from "@/lib/rate-limit";

afterEach(() => resetLoginRateLimit());

describe("login rate limiting", () => {
  it("blocks after 30 failures from one IP within the window", () => {
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < LOGIN_RATE_LIMIT_IP_MAX_FAILURES; i++) {
      recordLoginFailure("203.0.113.9", t0 + i * 1000);
    }
    const decision = checkLoginRateLimit("203.0.113.9", t0 + 60_000);
    expect(decision.blocked).toBe(true);
    expect(decision.retryAfterSeconds).toBeGreaterThan(0);
    // A different IP is unaffected; null IP never blocks.
    expect(checkLoginRateLimit("198.51.100.2", t0 + 60_000).blocked).toBe(false);
    expect(checkLoginRateLimit(null, t0).blocked).toBe(false);
  });

  it("unblocks once failures age out of the window", () => {
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < LOGIN_RATE_LIMIT_IP_MAX_FAILURES; i++) {
      recordLoginFailure("203.0.113.10", t0);
    }
    const after = t0 + LOGIN_RATE_LIMIT_WINDOW_MS + 1000;
    expect(checkLoginRateLimit("203.0.113.10", after).blocked).toBe(false);
  });

  it("clearing failures unblocks an IP", () => {
    const t0 = 1_000_000_000_000;
    for (let i = 0; i < LOGIN_RATE_LIMIT_IP_MAX_FAILURES; i++) {
      recordLoginFailure("203.0.113.11", t0);
    }
    clearLoginFailures("203.0.113.11");
    expect(checkLoginRateLimit("203.0.113.11", t0).blocked).toBe(false);
  });

  it("account lockout threshold is 10", () => {
    expect(ACCOUNT_LOCKOUT_MAX_FAILURES).toBe(10);
  });
});
