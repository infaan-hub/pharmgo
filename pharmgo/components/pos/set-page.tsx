"use client";

// Set quantity screen for piece-unit medicines scanned at the POS camera.
// Quantity can be entered in units/pieces or in packages; packages are
// converted to units for the existing per-unit barcode workflow. Confirming
// adds one cart scan with quantityMultiplier = N, then routes to the cart.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { apiGet, errorMessage } from "@/lib/api";
import { portalHref } from "@/lib/auth/roles";
import {
  formatPackageBreakdown,
  formatPackageSummary,
  formatUnitQuantity,
  getPackageBreakdown,
  isPackageCountedUnit,
  unitNoun,
  validPackageSize,
} from "@/lib/package-quantity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface LookupResult {
  medicine: {
    id: string;
    name: string;
    unitOfMeasure: string;
    packageSize?: number | null;
  };
  packaging: { quantityMultiplier: number; isPrimary: boolean };
  stock: number;
  availableUnits: number;
  expiryDate: string | null;
  batchNo: string | null;
}

export default function SetPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const [barcode, setBarcode] = React.useState("");
  const [quantity, setQuantity] = React.useState(1);
  const [packageQuantity, setPackageQuantity] = React.useState(1);
  const [packageMode, setPackageMode] = React.useState(false);
  const [lookup, setLookup] = React.useState<LookupResult | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setBarcode(params.get("barcode") ?? "");
  }, []);

  React.useEffect(() => {
    if (!barcode) return;
    let cancelled = false;
    setLoading(true);
    apiGet<LookupResult>(
      `/api/barcodes/lookup/?barcode=${encodeURIComponent(barcode)}`,
      { bypassCache: true },
    )
      .then((data) => {
        if (cancelled) return;
        setLookup(data);
      })
      .catch(() => {
        if (!cancelled) setLookup(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [barcode]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[860px] space-y-4">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted">
            Loading set screen…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!lookup) {
    return (
      <div className="mx-auto w-full max-w-[860px] space-y-4">
        <Card>
          <CardContent className="py-8 text-center text-sm text-red-100">
            Barcode not found or not accessible.
          </CardContent>
        </Card>
      </div>
    );
  }

  const medicine = lookup.medicine;
  const unitName = unitNoun(medicine.unitOfMeasure);
  const validUnitLabel =
    !lookup.packaging.isPrimary && lookup.packaging.quantityMultiplier === 1;
  const expired = Boolean(
    lookup.expiryDate && new Date(lookup.expiryDate).getTime() <= Date.now(),
  );
  const batchTracked = Boolean(lookup.batchNo && lookup.expiryDate);
  const reservedInCart = cart.settled
    .filter((scan) => scan.medicineId === lookup.medicine.id)
    .reduce((total, scan) => total + scan.quantityMultiplier, 0);
  const max = Math.max(0, lookup.availableUnits - reservedInCart);
  const packageSize = isPackageCountedUnit(medicine.unitOfMeasure)
    ? validPackageSize(medicine.packageSize)
    : null;
  const maxPackages = packageSize ? Math.floor(max / packageSize) : 0;
  const unitsToSell =
    packageMode && packageSize ? packageQuantity * packageSize : quantity;
  const validPackageCount =
    Number.isInteger(packageQuantity) && packageQuantity >= 1;
  const validQuantity =
    Number.isInteger(unitsToSell) && unitsToSell >= 1 && unitsToSell <= max;
  const unitPackageSummary = packageSize
    ? formatPackageSummary(quantity, packageSize, medicine.unitOfMeasure)
    : null;
  const packageUnits =
    packageMode && packageSize && validPackageCount
      ? packageQuantity * packageSize
      : 0;
  const packageUnitSummary = packageSize
    ? formatPackageSummary(packageUnits, packageSize, medicine.unitOfMeasure)
    : null;

  const confirm = async () => {
    if (!validQuantity) return;
    try {
      await cart.addScan(barcode, { quantityMultiplier: unitsToSell });
      const unitsLabel = formatUnitQuantity(
        unitsToSell,
        medicine.unitOfMeasure,
      );
      const packageLabel = packageSize
        ? formatPackageBreakdown(
            getPackageBreakdown(
              unitsToSell,
              packageSize,
              medicine.unitOfMeasure,
            ),
            medicine.unitOfMeasure,
          )
        : null;
      if (packageMode && packageLabel) {
        toast(`Added ${packageLabel} (${unitsLabel}) of ${medicine.name}.`);
      } else {
        toast(
          `Added ${unitsLabel}${packageLabel ? ` (${packageLabel})` : ""} of ${medicine.name}.`,
        );
      }
      router.push(portalHref(user?.role, "/pos/carts"));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[860px] space-y-4">
      <Card>
        <CardHeader
          title="Set quantity"
          subtitle={`${lookup.medicine.name} — choose how many ${unitName.many} to add.`}
        />
        <CardContent className="space-y-4 py-4">
          {!validUnitLabel ? (
            <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
              Scan a single-unit stock label. Package and catalogue barcodes are not available for POS.
            </p>
          ) : expired ? (
            <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
              This batch is expired and cannot be sold.
            </p>
          ) : !batchTracked ? (
            <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-yellow-100">
              This stock has no batch and expiry record. Ask a manager to assign its batch before selling.
            </p>
          ) : null}
          <p className="text-sm text-muted">
            Available unexpired {unitName.many}: <strong className="text-foreground">{max}</strong>. Setting a quantity above one assigns matching available unit labels to this sale.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className="block text-sm font-semibold text-foreground"
              htmlFor={packageMode ? "set-package-quantity" : "set-quantity"}
            >
              {packageMode
                ? `Quantity in packages (1 package = ${packageSize} ${unitName.many}, max ${maxPackages})`
                : `Quantity in units/pieces (default 1, max ${max})`}
            </label>
            <Button
              type="button"
              size="sm"
              variant={packageMode ? "default" : "secondary"}
              aria-pressed={packageMode}
              disabled={!packageSize}
              title={
                packageSize
                  ? "Enter how many packages to sell"
                  : "This medicine has no pieces-per-package value."
              }
              onClick={() => setPackageMode((open) => !open)}
            >
              Package quantity
            </Button>
          </div>

          {packageMode && packageSize ? (
            <>
              <Input
                id="set-package-quantity"
                type="number"
                min={1}
                max={maxPackages > 0 ? maxPackages : undefined}
                step={1}
                value={packageQuantity}
                onChange={(e) => setPackageQuantity(Number(e.target.value))}
              />
              <div className="rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-sm">
                {validPackageCount ? (
                  <>
                    <p className="font-semibold text-foreground">
                      {packageQuantity} package
                      {packageQuantity === 1 ? "" : "s"} × {packageSize}{" "}
                      {unitName.many} ={" "}
                      {formatUnitQuantity(packageUnits, medicine.unitOfMeasure)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Counts {packageUnits} unit label
                      {packageUnits === 1 ? "" : "s"} and sells as{" "}
                      {packageUnitSummary ??
                        `${packageQuantity} package${packageQuantity === 1 ? "" : "s"}`}{" "}
                      using the same unit-barcode checkout workflow.
                    </p>
                  </>
                ) : (
                  <p className="text-muted">
                    Enter a whole number of packages.
                  </p>
                )}
              </div>
              {maxPackages < 1 ? (
                <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-yellow-100">
                  Only {formatUnitQuantity(max, medicine.unitOfMeasure)} available;
                  a full package needs {packageSize}.
                </p>
              ) : packageUnits > max ? (
                <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-red-100">
                  Only {formatUnitQuantity(max, medicine.unitOfMeasure)} available;
                  choose up to {maxPackages} package
                  {maxPackages === 1 ? "" : "s"}.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <Input
                id="set-quantity"
                type="number"
                min={1}
                max={max}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
              {packageSize ? (
                <div className="rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-sm">
                  {unitPackageSummary ? (
                    <>
                      <p className="font-semibold text-foreground">
                        {formatUnitQuantity(
                          quantity,
                          medicine.unitOfMeasure,
                        )}{" "}
                        = <span className="text-primary">{unitPackageSummary}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Same workflow: {quantity} unit label
                        {quantity === 1 ? "" : "s"} will be taken and the
                        package count shown on the sale and receipt.
                      </p>
                    </>
                  ) : (
                    <p className="text-muted">
                      1 package ={" "}
                      {formatUnitQuantity(packageSize, medicine.unitOfMeasure)}.
                      Enter {packageSize} {unitName.many} for 1 package.
                    </p>
                  )}
                </div>
              ) : null}
            </>
          )}

          <Button
            onClick={() => void confirm()}
            disabled={
              !validUnitLabel ||
              !batchTracked ||
              expired ||
              max < 1 ||
              !validQuantity
            }
          >
            Confirm
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
