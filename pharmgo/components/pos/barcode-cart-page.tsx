"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { CustomerCheckoutFields } from "@/components/pos/checkout-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoney } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "@/lib/api";

export function BarcodeCartPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const portal = (path: string) => portalHref(user?.role, path);

  const doCheckout = async () => {
    if (cart.hasRxItems && !cart.prescriptionId) {
      toast("Attach an approved prescription for the Rx items in this cart.", "error");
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

      {cart.scans.length === 0 ? (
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
              {cart.groups.map((group) => (
                <div key={`${group.medicineId}:${group.quantityMultiplier}`} className="rounded-xl bg-white/[0.03] px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 truncate font-medium text-foreground">
                      {group.medicineName}
                    </p>
                    <span className="font-semibold text-foreground">
                      {formatMoney(group.total)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-faint">
                    {group.quantity} unit(s) · {formatMoney(group.unitPrice)} each
                    {group.quantityMultiplier !== 1 ? ` · pack ×${group.quantityMultiplier}` : ""}
                  </p>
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
              ))}
              {cart.pendingCount > 0 ? (
                <p className="text-xs text-warning">
                  {cart.pendingCount} scan(s) still checking — checkout waits for them.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader title="Customer & payment" />
            <CardContent className="space-y-4 py-4">
              <CustomerCheckoutFields
                customer={cart.customer}
                onCustomerChange={cart.setCustomer}
                paymentMethod={cart.paymentMethod}
                onPaymentMethodChange={(m) =>
                  cart.setPaymentMethod(m as never)
                }
                discount={cart.discount}
                onDiscountChange={cart.setDiscount}
                prescriptionId={cart.prescriptionId}
                onPrescriptionChange={cart.setPrescriptionId}
                hasRxItems={cart.hasRxItems}
              />
              {cart.error ? (
                <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
                  {cart.error}
                </p>
              ) : null}
              <dl className="space-y-1.5 border-t border-white/[0.07] pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="font-medium">{formatMoney(cart.subtotal)}</dd>
                </div>
                {cart.effectiveDiscount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="font-medium text-warning">
                      -{formatMoney(cart.effectiveDiscount)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-bold">
                  <dt>Total</dt>
                  <dd>{formatMoney(cart.total)}</dd>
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
                Server-confirmed only — if the device is offline the sale
                is not queued; your scans stay here for retry.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
