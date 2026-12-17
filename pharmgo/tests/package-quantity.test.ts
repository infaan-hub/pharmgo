import { describe, expect, it } from "vitest";
import {
  formatPackageBreakdown,
  formatPackageSummary,
  formatUnitQuantity,
  getPackageBreakdown,
  isPackageCountedUnit,
  validPackageSize,
} from "@/lib/package-quantity";
import { generateReceipt } from "@/lib/receipt";

describe("package counting", () => {
  it("only counts packaged unit types", () => {
    for (const unit of ["each", "tablet", "capsule", "strip"]) {
      expect(isPackageCountedUnit(unit)).toBe(true);
    }
    for (const unit of ["bottle", "ml", "box", "pack"]) {
      expect(isPackageCountedUnit(unit)).toBe(false);
    }
    expect(isPackageCountedUnit(null)).toBe(false);
  });

  it("treats package sizes below 2 as not configured", () => {
    expect(validPackageSize(10)).toBe(10);
    expect(validPackageSize(1)).toBeNull();
    expect(validPackageSize(null)).toBeNull();
  });

  it.each(["each", "tablet", "capsule", "strip"])(
    "formats %s packages with remainders",
    (unit) => {
      const noun = unit === "each" ? "piece" : unit;
      const plural = unit === "each" ? "pieces" : `${noun}s`;
      expect(getPackageBreakdown(10, 10, unit)).toEqual({
        totalUnits: 10,
        packageSize: 10,
        packages: 1,
        remainderUnits: 0,
      });
      expect(
        formatPackageBreakdown(getPackageBreakdown(10, 10, unit), unit),
      ).toBe("1 package");
      expect(formatPackageSummary(10, 10, unit)).toBe(
        `1 package (10 ${plural})`,
      );
      expect(formatPackageSummary(20, 10, unit)).toBe(
        `2 packages (20 ${plural})`,
      );
      expect(formatPackageSummary(15, 10, unit)).toBe(
        `1 package + 5 ${plural}`,
      );
      expect(formatPackageSummary(9, 10, unit)).toBeNull();
    },
  );

  it("ignores package counting for bottle/ml/box/pack", () => {
    expect(formatPackageSummary(10, 10, "bottle")).toBeNull();
  });

  it("formats unit quantities", () => {
    expect(formatUnitQuantity(1, "tablet")).toBe("1 tablet");
    expect(formatUnitQuantity(10, "strip")).toBe("10 strips");
    expect(formatUnitQuantity(10, "each")).toBe("10 pieces");
  });
});

describe("thermal receipt package display", () => {
  const base = {
    saleId: "1",
    controlNumber: "ZN0001",
    customerFullName: "",
    customerEmail: "",
    pharmacyName: "Test Pharmacy",
    items: [
      {
        productId: "1",
        productName: "Amoxicillin",
        price: 500,
        quantity: 10,
        lineTotal: 5000,
        unitOfMeasure: "capsule",
        packageSize: 10,
      },
    ],
    subtotal: 5000,
    discount: 0,
    grandTotal: 5000,
    paymentMethod: "cash",
    paymentStatus: "confirmed",
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };

  it("prints one package for ten capsule units", () => {
    const text = generateReceipt(base);
    expect(text).toContain("Amoxicillin x10");
    expect(text).toContain("= 1 package (10 capsules)");
  });

  it("omits the package line for non-packaged units", () => {
    const text = generateReceipt({
      ...base,
      items: [{ ...base.items[0]!, unitOfMeasure: "bottle" }],
    });
    expect(text).not.toContain("package");
  });
});
