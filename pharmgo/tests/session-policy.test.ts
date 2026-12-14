import { describe, expect, it } from "vitest";
import { refreshSessionDeadline } from "@/lib/auth/jwt";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  APP_REFRESH_TOKEN_TTL_SECONDS,
  BROWSER_SESSION_TTL_SECONDS,
} from "@/lib/env";

describe("session TTL policy", () => {
  it("access tokens live 30 minutes", () => {
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(30 * 60);
  });

  it("browser sessions expire absolutely after 3 hours from sign-in", () => {
    const t0 = 1_700_000_000;
    const first = refreshSessionDeadline("browser", t0);
    expect(first).toBe(t0 + BROWSER_SESSION_TTL_SECONDS);
    // Later refreshes preserve the original deadline.
    const later = refreshSessionDeadline("browser", t0 + 3600, first);
    expect(later).toBe(first);
  });

  it("installed-app sessions slide on every refresh", () => {
    const t0 = 1_700_000_000;
    const first = refreshSessionDeadline("app", t0);
    expect(first).toBe(t0 + APP_REFRESH_TOKEN_TTL_SECONDS);
    const later = refreshSessionDeadline("app", t0 + 3600, first);
    expect(later).toBe(t0 + 3600 + APP_REFRESH_TOKEN_TTL_SECONDS);
    expect(later).toBeGreaterThan(first);
  });
});
