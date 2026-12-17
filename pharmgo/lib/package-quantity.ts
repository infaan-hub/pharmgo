// Package counting for piece-based units. A package is a counting and display
// view only: stock deduction, unit-label consumption, and checkout stay in
// single units.

export const PACKAGE_COUNT_UNITS = new Set([
  "each",
  "tablet",
  "capsule",
  "strip",
]);

const UNIT_NOUNS: Record<string, { one: string; many: string }> = {
  each: { one: "piece", many: "pieces" },
  tablet: { one: "tablet", many: "tablets" },
  capsule: { one: "capsule", many: "capsules" },
  strip: { one: "strip", many: "strips" },
  bottle: { one: "bottle", many: "bottles" },
  ml: { one: "ml", many: "ml" },
  box: { one: "box", many: "boxes" },
  pack: { one: "pack", many: "packs" },
};

export interface PackageBreakdown {
  totalUnits: number;
  packageSize: number;
  packages: number;
  remainderUnits: number;
}

export function isPackageCountedUnit(unitOfMeasure?: string | null): boolean {
  if (!unitOfMeasure) return false;
  return PACKAGE_COUNT_UNITS.has(unitOfMeasure.trim().toLowerCase());
}

export function validPackageSize(packageSize?: number | null): number | null {
  if (typeof packageSize !== "number" || !Number.isFinite(packageSize)) {
    return null;
  }
  const size = Math.floor(packageSize);
  return size > 1 ? size : null;
}

export function unitNoun(unitOfMeasure?: string | null): {
  one: string;
  many: string;
} {
  const key = (unitOfMeasure ?? "each").trim().toLowerCase();
  return UNIT_NOUNS[key] ?? { one: "unit", many: "units" };
}

export function formatUnitQuantity(
  units: number,
  unitOfMeasure?: string | null,
): string {
  const { one, many } = unitNoun(unitOfMeasure);
  const count = Number.isFinite(units) ? Math.max(0, Math.floor(units)) : 0;
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

export function getPackageBreakdown(
  totalUnits: number,
  packageSize?: number | null,
  unitOfMeasure?: string | null,
): PackageBreakdown | null {
  if (!isPackageCountedUnit(unitOfMeasure)) return null;
  const size = validPackageSize(packageSize);
  if (!size || !Number.isFinite(totalUnits) || totalUnits <= 0) return null;
  const units = Math.floor(totalUnits);
  return {
    totalUnits: units,
    packageSize: size,
    packages: Math.floor(units / size),
    remainderUnits: units % size,
  };
}

/** "1 package" / "2 packages" / "1 package + 5 tablets"; null below one package. */
export function formatPackageBreakdown(
  breakdown: PackageBreakdown | null,
  unitOfMeasure?: string | null,
): string | null {
  if (!breakdown || breakdown.packages < 1) return null;
  const packageLabel = `${breakdown.packages.toLocaleString("en-US")} ${
    breakdown.packages === 1 ? "package" : "packages"
  }`;
  if (breakdown.remainderUnits === 0) return packageLabel;
  const { one, many } = unitNoun(unitOfMeasure);
  return `${packageLabel} + ${breakdown.remainderUnits.toLocaleString("en-US")} ${
    breakdown.remainderUnits === 1 ? one : many
  }`;
}

/** "1 package (10 tablets)" for exact packages; "1 package + 5 tablets" with remainder. */
export function formatPackageSummary(
  totalUnits: number,
  packageSize?: number | null,
  unitOfMeasure?: string | null,
): string | null {
  const breakdown = getPackageBreakdown(totalUnits, packageSize, unitOfMeasure);
  const label = formatPackageBreakdown(breakdown, unitOfMeasure);
  if (!breakdown || !label) return null;
  if (breakdown.remainderUnits === 0) {
    return `${label} (${formatUnitQuantity(breakdown.totalUnits, unitOfMeasure)})`;
  }
  return label;
}
