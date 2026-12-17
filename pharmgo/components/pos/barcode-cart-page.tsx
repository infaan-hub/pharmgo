"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { PaymentCheckoutFields } from "@/components/pos/checkout-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import {
  formatPackageSummary,
  formatUnitQuantity,
} from "@/lib/package-quantity";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";

export function BarcodeCartPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const portal = (path: string) => portalHref(user?.role, path);

  const doCheckout = async () => {
    if (cart.hasRxItems && !cart.prescriptionCoversRx) {
      toast("Capture a prescription for the Rx items in this cart.", "error");
      router.push(portal("/pos/rx"));
      return;
    }
    try {
      const receipt = await cart.checkout();
      toast(`Sale #${receipt.saleId} completed.`);
      router.push(portal(`/receipt/${receipt.saleId}`));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const clearScannedCart = () => {
    if (!window.confirm("Clear all scanned labels from this cart?")) return;
    cart.clear();
    toast("Scanned cart cleared.");
  };

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1120px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Counter POS
          </p>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Scanned cart
          </h1>
          <p className="mt-1 text-sm text-muted">
            Review every scanned label, then take payment.
          </p>
        </div>
        <Link href={portal("/pos/camera")}>
          <Button variant="secondary">Continue scanning</Button>
        </Link>
      </div>

      {!cart.hydrated ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Loading scanned cart…
          </CardContent>
        </Card>
      ) : cart.scans.length === 0 ? (
        <Card>
          <EmptyState
            title="Cart is empty"
            subtitle="Scan unit labels with the camera to build this sale."
            action={
              <Link href={portal("/pos/camera")}>
                <Button>Open scanner</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
          <Card className="h-fit">
            <CardHeader
              title="Labels"
              subtitle={`${cart.settled.length} settled${cart.pendingCount ? ` · ${cart.pendingCount} checking…` : ""}`}
            />
            <CardContent className="space-y-2 py-3">
              {cart.groups.map((group) => {
                const unitLabel = formatUnitQuantity(
                  group.quantity,
                  group.unitOfMeasure,
                );
                const packageSummary = formatPackageSummary(
                  group.quantity,
                  group.packageSize,
                  group.unitOfMeasure,
                );
                return (
                  <div
                    key={`${group.medicineId}:${group.quantityMultiplier}`}
                    className="rounded-xl bg-white/[0.03] px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="min-w-0 truncate font-medium text-foreground">
                        {group.medicineName}
                      </p>
                      <span className="font-semibold text-foreground">
                        {formatMoney(group.total)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-faint">
                      {unitLabel} · {formatMoney(group.unitPrice)} each
                    </p>
                    {packageSummary ? (
                      <p className="mt-1.5 inline-flex items-center rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                        {packageSummary}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {group.scans.map((s) => (
                        <span
                          key={s.barcode}
                          className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] py-1 pl-2.5 pr-1 text-[11px] text-muted"
                        >
                          {s.barcode}
                          <button
                            type="button"
                            aria-label={`Remove ${s.barcode}`}
                            onClick={() => cart.removeScan(s.barcode)}
                            className="rounded-full px-1.5 text-faint hover:text-danger"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {group.scans.some((s) => s.requiresPrescription) ? (
                        <Badge tone="warning">Rx — prescription required</Badge>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {cart.pendingCount > 0 ? (
                <p className="text-xs text-warning">
                  {cart.pendingCount} scan(s) still checking — checkout waits for them.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader
              title="Payment method"
              subtitle="Choose how the customer is paying."
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  className="whitespace-nowrap text-muted hover:bg-danger/10 hover:text-danger"
                  onClick={clearScannedCart}
                >
                  Clear scanned cart
                </Button>
              }
            />
            <CardContent className="space-y-4 py-4">
              {cart.hasRxItems && !cart.prescriptionCoversRx ? (
                <div className="rounded-2xl border border-primary/30 bg-primary/10 px-3.5 py-3">
                  <p className="text-sm font-semibold text-foreground">
                    Prescription required
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Capture a prescription photo or an agreed statement for the
                    Rx items in this cart before taking payment.
                  </p>
                  <Link href={portal("/pos/rx")} className="mt-2.5 inline-block">
                    <Button size="sm">Capture prescription</Button>
                  </Link>
                </div>
              ) : cart.hasRxItems && cart.prescription ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-primary/[0.08] px-3.5 py-2.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <CheckIcon size={14} className="text-primary" /> Rx #
                    {cart.prescription.id} attached
                  </span>
                  <Link
                    href={portal("/pos/rx")}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    View
                  </Link>
                </div>
              ) : null}
              <PaymentCheckoutFields
                paymentMethod={cart.paymentMethod}
                onPaymentMethodChange={cart.setPaymentMethod}
                discount={cart.discount}
                onDiscountChange={cart.setDiscount}
              />
              {cart.error ? (
                <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
                  {cart.error}
                </p>
              ) : null}
              <dl className="space-y-1.5 border-t border-white/[0.07] pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Scanned labels</dt>
                  <dd className="font-medium tabular-nums">{cart.settled.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="font-medium tabular-nums">{formatMoney(cart.subtotal)}</dd>
                </div>
                {cart.effectiveDiscount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="font-medium tabular-nums text-warning">
                      -{formatMoney(cart.effectiveDiscount)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-bold">
                  <dt>Total due</dt>
                  <dd className="tabular-nums">{formatMoney(cart.total)}</dd>
                </div>
              </dl>
              <Button
                className="w-full"
                size="lg"
                loading={cart.checkingOut}
                disabled={cart.settled.length === 0 || cart.pendingCount > 0}
                onClick={() => void doCheckout()}
              >
                Complete sale · {formatMoney(cart.total)}
              </Button>
              <p className="text-center text-xs text-faint">
                Server-confirmed only — if the device is offline the sale is
                not queued; your scans stay here for retry.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
