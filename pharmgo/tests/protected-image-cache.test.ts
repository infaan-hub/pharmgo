import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearProtectedImageCache,
  getCachedProtectedImage,
  getOrLoadProtectedImage,
  setCachedProtectedImage,
} from "@/lib/protected-image-cache";

describe("protected image blob cache", () => {
  afterEach(() => {
    clearProtectedImageCache();
    vi.useRealTimers();
  });

  it("stores and returns blobs for a src", () => {
    const blob = new Blob(["hello"], { type: "image/png" });
    setCachedProtectedImage("/api/x/image", blob);
    expect(getCachedProtectedImage("/api/x/image")).toBe(blob);
  });

  it("evicts expired entries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    const blob = new Blob(["hello"]);
    setCachedProtectedImage("/api/x/image", blob);
    vi.advanceTimersByTime(11 * 60 * 1000);
    expect(getCachedProtectedImage("/api/x/image")).toBeUndefined();
  });

  it("coalesces concurrent loads for the same src", async () => {
    const loader = vi.fn(
      () =>
        new Promise<Blob>((resolve) => {
          setTimeout(() => resolve(new Blob(["x"])), 10);
        }),
    );
    const first = getOrLoadProtectedImage("/api/y/image", loader);
    const second = getOrLoadProtectedImage("/api/y/image", loader);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(await first).toBeInstanceOf(Blob);
    expect(await second).toBeInstanceOf(Blob);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("clears cached blobs", () => {
    const blob = new Blob(["hello"]);
    setCachedProtectedImage("/api/z/image", blob);
    clearProtectedImageCache();
    expect(getCachedProtectedImage("/api/z/image")).toBeUndefined();
  });
});
