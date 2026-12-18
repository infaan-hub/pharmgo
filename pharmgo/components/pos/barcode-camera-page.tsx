"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/format";
import {
  formatPackageSummary,
  formatUnitQuantity,
} from "@/lib/package-quantity";
import { useToast } from "@/components/ui/toast";

interface LookupResponse {
  medicine: {
    id: string;
    name: string;
    unitOfMeasure: string;
    packageSize?: number | null;
  };
  packaging: { quantityMultiplier: number; isPrimary: boolean };
  isSold: boolean;
}

export function BarcodeCameraPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const [lastError, setLastError] = React.useState<string | null>(null);
  const handlingRef = React.useRef(false);

  const handleScan = async (code: string) => {
    if (handlingRef.current) return;
    const trimmed = code.trim();
    if (!trimmed) return;
    handlingRef.current = true;
    try {
      let found: LookupResponse | null = null;
      try {
        found = await apiGet<LookupResponse>(
          `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
          { bypassCache: true },
        );
      } catch {
        // Lookup errors are surfaced by cart.addScan.
      }
      // An already sold / used label is declined here, before any redirect,
      // so the camera page never navigates away for it.
      if (found?.isSold) {
        throw new Error(
          `Barcode ${trimmed} was already sold and cannot be scanned again.`,
        );
      }
      if (
        found &&
        ["each", "tablet", "capsule", "strip"].includes(
          found.medicine.unitOfMeasure,
        ) &&
        !found.packaging.isPrimary &&
        found.packaging.quantityMultiplier === 1
      ) {
        handlingRef.current = false;
        router.push(
          portalHref(
            user?.role,
            `/pos/set?barcode=${encodeURIComponent(trimmed)}&medicine=${found.medicine.id}`,
          ),
        );
        return;
      }
      const settled = await cart.addScan(trimmed);
      setLastError(null);
      router.push(
        portalHref(
          user?.role,
          settled.requiresPrescription ? "/pos/rx" : "/pos/carts",
        ),
      );
      window.setTimeout(() => {
        handlingRef.current = false;
      }, 1500);
    } catch (err) {
      handlingRef.current = false;
      const message = err instanceof Error ? err.message : "Scan failed.";
      setLastError(message);
      toast(message, "error");
      // Rethrow so the scanner plays the single decline buzz.
      throw err;
    }
  };

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1120px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Counter POS
          </p>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Scan each unit label
          </h1>
          <p className="mt-1 text-sm text-muted">
            {cart.settled.length} settled scan(s)
            {cart.pendingCount > 0 ? ` · ${cart.pendingCount} checking…` : ""} ·{" "}
            {formatMoney(cart.subtotal)}
          </p>
          <p className="mt-0.5 text-xs text-faint">
            OTC labels continue to the cart; Rx labels open prescription capture
            automatically.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={portalHref(user?.role, "/pos")}>
            <Button variant="secondary">POS home</Button>
          </Link>
          <Button
            onClick={() =>
              router.push(portalHref(user?.role, "/pos/carts"))
            }
            disabled={cart.settled.length === 0}
          >
            Review cart ({cart.settled.length})
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card>
          <CardContent className="py-4">
            <BarcodeCameraScanner
              title="Camera scanner"
              continuous
              onScan={handleScan}
            />
            {lastError ? (
              <p className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
                {lastError}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader
            title="Scanned items"
            subtitle="One label = one physical unit"
            action={
              cart.scans.length > 0 ? (
                <Button size="sm" variant="ghost" onClick={cart.clear}>
                  Clear
                </Button>
              ) : undefined
            }
          />
          <CardContent className="max-h-[480px] space-y-2 overflow-y-auto py-3">
            {cart.scans.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No scans yet. Point the camera at a unit label.
              </p>
            ) : (
              [...cart.scans].reverse().map((scan, idx) => {
                const packageSummary =
                  scan.quantityMultiplier !== 1
                    ? formatPackageSummary(
                        scan.quantityMultiplier,
                        scan.packageSize,
                        scan.unitOfMeasure,
                      )
                    : null;
                return (
                  <div
                    key={`${scan.barcode}-${idx}`}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {scan.pending ? "Checking…" : scan.medicineName}
                      </p>
                      <p className="truncate text-xs text-faint">
                        {scan.barcode}
                        {scan.quantityMultiplier !== 1
                          ? ` · ${formatUnitQuantity(scan.quantityMultiplier, scan.unitOfMeasure)}`
                          : ""}
                        {packageSummary ? ` · ${packageSummary}` : ""}
                        {scan.requiresPrescription ? " · Rx" : ""}
                      </p>
                    </div>
                    {scan.pending ? (
                      <Badge tone="warning">Checking</Badge>
                    ) : (
                      <span className="text-sm font-semibold text-foreground">
                        {formatMoney(scan.price)}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${scan.barcode}`}
                      onClick={() => cart.removeScan(scan.barcode)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-faint hover:bg-danger/10 hover:text-danger"
                    >
                      Remove
                    </button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
