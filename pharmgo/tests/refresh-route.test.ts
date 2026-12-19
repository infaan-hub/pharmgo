import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => {
  class AuthError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    AuthError,
    refreshTokens: vi.fn(),
    getRefreshCookie: vi.fn(),
    setRefreshCookie: vi.fn(),
    isSecureRequest: vi.fn(() => true),
  };
});

vi.mock("@/services/auth.service", () => ({
  refreshTokens: mocks.refreshTokens,
  AuthError: mocks.AuthError,
}));

vi.mock("@/lib/session-cookie", () => ({
  getRefreshCookie: mocks.getRefreshCookie,
  setRefreshCookie: mocks.setRefreshCookie,
  isSecureRequest: mocks.isSecureRequest,
}));

import { POST } from "@/app/api/auth/refresh/route";

function refreshRequest() {
  return new NextRequest("https://pharmgo.test/api/auth/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientKind: "app" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRefreshCookie.mockResolvedValue("refresh-token");
  mocks.isSecureRequest.mockReturnValue(true);
});

describe("POST /api/auth/refresh", () => {
  it("rotates the cookie using the request-derived Secure flag", async () => {
    const user = { id: "1", username: "admin", role: "admin" };
    mocks.refreshTokens.mockResolvedValue({
      access: "new-access",
      refresh: "new-refresh",
      refreshMaxAgeSeconds: 3600,
      user,
    });

    const res = await POST(refreshRequest());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ access: "new-access", user });
    expect(mocks.refreshTokens).toHaveBeenCalledWith("refresh-token", "app");
    expect(mocks.setRefreshCookie).toHaveBeenCalledWith(
      "new-refresh",
      3600,
      true,
    );
  });

  it("does not clear the shared cookie on an AuthError (rotation race)", async () => {
    mocks.refreshTokens.mockRejectedValue(
      new mocks.AuthError("Session expired. Please sign in again.", 401),
    );

    const res = await POST(refreshRequest());

    expect(res.status).toBe(401);
    expect(mocks.setRefreshCookie).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({
      detail: "Session expired. Please sign in again.",
    });
  });

  it("answers 200 without a token when no session is presented", async () => {
    mocks.getRefreshCookie.mockResolvedValue(null);

    const res = await POST(
      new NextRequest("https://pharmgo.test/api/auth/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ access: null });
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    expect(mocks.setRefreshCookie).not.toHaveBeenCalled();
  });
});
