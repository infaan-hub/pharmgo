import { describe, expect, it } from "vitest";
import { isValidCode128, normalizeBarcode } from "@/lib/barcodes";
import { sceneHasNewItem } from "@/lib/visual-item-detection";
import { isLargeDiscount, stockCrossing } from "@/lib/notifications";
import { LOW_STOCK_THRESHOLD } from "@/lib/inventory";

describe("Code 128 helpers", () => {
  it("trims scanner noise", () => {
    expect(normalizeBarcode(" 900000000001\n")).toBe("900000000001");
    expect(normalizeBarcode(null)).toBe("");
  });

  it("accepts printable ASCII up to 80 chars", () => {
    expect(isValidCode128("PG-SEED-001")).toBe(true);
    expect(isValidCode128("A".repeat(80))).toBe(true);
    expect(isValidCode128("A".repeat(81))).toBe(false);
    expect(isValidCode128("")).toBe(false);
    expect(isValidCode128("café")).toBe(false); // non-ASCII
    expect(isValidCode128("a\tb")).toBe(false); // control char
  });
});

describe("visual item detection", () => {
  const blank = new Uint8Array(100).fill(128);

  it("ignores an unchanged scene", () => {
    expect(sceneHasNewItem(blank, blank)).toBe(false);
  });

  it("detects a new dark object covering part of the frame", () => {
    const current = new Uint8Array(blank);
    for (let i = 0; i < 30; i++) current[i] = 10; // 30% of pixels changed
    expect(sceneHasNewItem(current, blank)).toBe(true);
  });

  it("ignores a pure brightness shift (auto-exposure)", () => {
    const brighter = new Uint8Array(blank).map((v) => v + 20);
    expect(sceneHasNewItem(brighter, blank)).toBe(false);
  });

  it("rejects mismatched sample sizes", () => {
    expect(sceneHasNewItem(new Uint8Array(10), blank)).toBe(false);
  });
});

describe("stock crossings & discount alerts", () => {
  it("detects out-of-stock and low-stock crossings only", () => {
    expect(stockCrossing(3, 0)).toBe("out");
    expect(stockCrossing(0, 0)).toBeNull();
    expect(stockCrossing(LOW_STOCK_THRESHOLD + 5, LOW_STOCK_THRESHOLD)).toBe("low");
    expect(stockCrossing(LOW_STOCK_THRESHOLD, LOW_STOCK_THRESHOLD - 1)).toBeNull();
    expect(stockCrossing(2, 50)).toBeNull(); // restock is not a crossing
  });

  it("flags discounts at or above 20%", () => {
    expect(isLargeDiscount(100000, 20000)).toBe(true);
    expect(isLargeDiscount(100000, 19999)).toBe(false);
    expect(isLargeDiscount(0, 0)).toBe(false);
  });
});
