import { describe, expect, it } from "vitest";
import {
  ALL_GENERICS,
  GENERIC_CATEGORIES,
  GENERIC_MAX_LENGTH,
  genericCategoryFor,
  normalizeGenericName,
} from "@/lib/generics";

describe("Tanzania generic medicines catalog", () => {
  it("has the 14 reference categories, each with items", () => {
    expect(GENERIC_CATEGORIES).toHaveLength(14);
    for (const category of GENERIC_CATEGORIES) {
      expect(category.id).toMatch(/^[a-z0-9-]+$/);
      expect(category.label.length).toBeGreaterThan(0);
      expect(category.items.length).toBeGreaterThan(0);
      for (const item of category.items) expect(item.trim()).toBe(item);
    }
  });

  it("uses unique category ids", () => {
    const ids = GENERIC_CATEGORIES.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("flattens to a sorted, duplicate-free list", () => {
    expect(ALL_GENERICS.length).toBe(new Set(ALL_GENERICS).size);
    expect([...ALL_GENERICS].sort((a, b) => a.localeCompare(b))).toEqual(
      ALL_GENERICS,
    );
    // Combination medicines keep their full generic name.
    expect(ALL_GENERICS).toContain("Amoxicillin + clavulanic acid");
    expect(ALL_GENERICS).toContain("Paracetamol");
  });

  it("normalizes a picked name for storage", () => {
    expect(normalizeGenericName("  Paracetamol ")).toBe("Paracetamol");
    expect(normalizeGenericName("")).toBeNull();
    expect(normalizeGenericName("   ")).toBeNull();
    expect(normalizeGenericName(undefined)).toBeNull();
    expect(normalizeGenericName(42)).toBeNull();
    expect(normalizeGenericName("x".repeat(GENERIC_MAX_LENGTH + 10))).toHaveLength(
      GENERIC_MAX_LENGTH,
    );
  });

  it("finds the category for a generic name (case-insensitive)", () => {
    expect(genericCategoryFor("paracetamol")?.id).toBe("painkillers");
    expect(genericCategoryFor("Metformin")?.id).toBe("diabetes");
    expect(genericCategoryFor("Not a medicine")).toBeUndefined();
  });
});
