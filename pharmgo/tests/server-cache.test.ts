import { afterEach, describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/server-cache";

describe("TtlCache", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("serves cached values within the TTL and reloads after expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T10:00:00Z"));
    const cache = new TtlCache<number>({ defaultTtlMs: 10_000 });
    const loader = vi.fn(async () => 1);

    expect(await cache.getOrLoad("k", loader)).toBe(1);
    expect(await cache.getOrLoad("k", loader)).toBe(1);
    expect(loader).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10_001);
    loader.mockResolvedValue(2);
    expect(await cache.getOrLoad("k", loader)).toBe(2);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent loads for the same key", async () => {
    const cache = new TtlCache<string>();
    const pending: { resolve: ((value: string) => void) | null } = {
      resolve: null,
    };
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          pending.resolve = resolve;
        }),
    );

    const first = cache.getOrLoad("k", loader);
    const second = cache.getOrLoad("k", loader);
    expect(loader).toHaveBeenCalledTimes(1);
    pending.resolve?.("done");
    expect(await Promise.all([first, second])).toEqual(["done", "done"]);
  });

  it("does not cache a failed load", async () => {
    const cache = new TtlCache<number>();
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(cache.getOrLoad("k", failing)).rejects.toThrow("boom");

    const working = vi.fn(async () => 42);
    expect(await cache.getOrLoad("k", working)).toBe(42);
    expect(working).toHaveBeenCalledTimes(1);
  });

  it("evicts the least-recently-used entry past maxEntries", () => {
    const cache = new TtlCache<number>({ maxEntries: 2, defaultTtlMs: 60_000 });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1); // touch a, so b becomes oldest
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
  });
});
