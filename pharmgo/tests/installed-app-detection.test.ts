import { afterEach, describe, expect, it, vi } from "vitest";
import { detectSessionClientKind, isInstalledApp } from "@/lib/auth/client";
import { isSecureRequest } from "@/lib/session-cookie";
import { NextRequest } from "next/server";

interface WindowStub {
  navigator?: { standalone?: boolean };
  matchMedia?: (query: string) => { matches: boolean };
  referrer?: string;
}

function stubBrowser(options: {
  standalone?: boolean;
  matches?: string[];
  referrer?: string;
  noMatchMedia?: boolean;
}) {
  const matches = new Set(options.matches ?? []);
  const windowStub: WindowStub = {
    navigator: options.standalone === undefined ? {} : { standalone: options.standalone },
    ...(options.noMatchMedia
      ? {}
      : {
          matchMedia: (query: string) => ({ matches: matches.has(query) }),
        }),
  };
  vi.stubGlobal("window", windowStub);
  vi.stubGlobal("document", { referrer: options.referrer ?? "" });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("installed app detection", () => {
  it("is false outside the browser", () => {
    expect(isInstalledApp()).toBe(false);
    expect(detectSessionClientKind()).toBe("browser");
  });

  it("detects iOS home-screen apps via navigator.standalone", () => {
    stubBrowser({ standalone: true });

    expect(isInstalledApp()).toBe(true);
    expect(detectSessionClientKind()).toBe("app");
  });

  it.each([
    "(display-mode: standalone)",
    "(display-mode: minimal-ui)",
    "(display-mode: window-controls-overlay)",
  ])("detects installed windows reporting %s", (mode) => {
    stubBrowser({ standalone: false, matches: [mode] });

    expect(isInstalledApp()).toBe(true);
    expect(detectSessionClientKind()).toBe("app");
  });

  it("detects Android Trusted Web Activity launches", () => {
    stubBrowser({ referrer: "android-app://com.pharmgo.app/" });

    expect(isInstalledApp()).toBe(true);
  });

  it("stays a browser in normal tabs and https referrers", () => {
    stubBrowser({ standalone: false, referrer: "https://pharmgo.test/stores" });

    expect(isInstalledApp()).toBe(false);
    expect(detectSessionClientKind()).toBe("browser");
  });

  it("stays a browser when matchMedia is unavailable", () => {
    stubBrowser({ standalone: false, noMatchMedia: true });

    expect(isInstalledApp()).toBe(false);
  });
});

describe("refresh cookie Secure flag", () => {
  it("follows the forwarded protocol", () => {
    const https = new NextRequest("http://internal/api/auth/refresh", {
      headers: { "x-forwarded-proto": "https, http" },
    });
    const http = new NextRequest("https://pharmgo.test/api/auth/refresh", {
      headers: { "x-forwarded-proto": "http" },
    });

    expect(isSecureRequest(https)).toBe(true);
    expect(isSecureRequest(http)).toBe(false);
  });

  it("falls back to the request URL protocol", () => {
    expect(
      isSecureRequest(new NextRequest("https://pharmgo.test/api/auth/refresh")),
    ).toBe(true);
    expect(
      isSecureRequest(new NextRequest("http://localhost:3000/api/auth/refresh")),
    ).toBe(false);
  });
});
