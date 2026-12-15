"use client";

// Dedicated basket review for the catalogue POS cart.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePosCart } from "@/hooks/usePosCart";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { CustomerCheckoutFields } from "@/components/pos/checkout-fields";
import { QuantityStepper } from "@/components/pos/pos-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { formatMoney } from "@/lib/format";
import { errorMessage } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { XIcon } from "@/components/ui/icons";

export default function ShoppingCartPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = usePosCart();

  const doCheckout = async () => {
    if (cart.hasRxItems && !cart.prescriptionId) {
      toast("Attach an approved prescription for the Rx items in this basket.", "error");
      return;
    }
    try {
      const receipt = await cart.checkout();
      toast(`Sale #${receipt.saleId} completed.`);
      router.push(portalHref(user?.role, `/receipt/${receipt.saleId}`));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Point of Sale"
        title="Basket review"
        description="Review every line, customer, and payment before the server confirms the sale."
        actions={
          <Link href={portalHref(user?.role, "/pos")}>
            <Button variant="secondary">Back to POS</Button>
          </Link>
        }
      />

      {cart.items.length === 0 ? (
        <Card>
          <EmptyState
            title="Basket is empty"
            subtitle="Add medicines from the POS catalogue or scan a unit label."
            action={
              <Link href={portalHref(user?.role, "/pos")}>
                <Button>Open POS</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
          <Card className="h-fit">
            <CardHeader
              title="Items"
              subtitle={`${cart.items.filter((i) => !i.pending).length} line(s)${cart.pendingCount ? ` · ${cart.pendingCount} scanning…` : ""}`}
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (window.confirm("Clear the whole basket?")) cart.clear();
                  }}
                >
                  Clear basket
                </Button>
              }
            />
            <CardContent className="space-y-2 py-3">
              {cart.items.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">
                      {item.pending ? "Checking barcode…" : item.medicineName}
                      {item.requiresPrescription ? (
                        <Badge tone="warning" className="ml-2">Rx</Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-faint">
                      {formatMoney(item.price)} each · {item.barcode ?? ""}
                    </p>
                  </div>
                  {item.pending ? (
                    <Badge tone="warning">Checking</Badge>
                  ) : (
                    <>
                      <QuantityStepper
                        small
                        value={item.quantity}
                        onChange={(value) => cart.setQuantity(item.key, value)}
                      />
                      <span className="w-20 text-right font-semibold">
                        {formatMoney(item.price * item.quantity)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${item.medicineName}`}
                        onClick={() => cart.removeItem(item.key)}
                        className="rounded-lg p-1.5 text-faint hover:bg-danger/10 hover:text-danger"
                      >
                        <XIcon size={15} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="h-fit">
            <CardHeader title="Customer & payment" />
            <CardContent className="space-y-4 py-4">
              <CustomerCheckoutFields
                customer={cart.customer}
                onCustomerChange={cart.setCustomer}
                paymentMethod={cart.paymentMethod}
                onPaymentMethodChange={cart.setPaymentMethod}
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
                  <dd>{formatMoney(cart.subtotal)}</dd>
                </div>
                {cart.effectiveDiscount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="text-warning">-{formatMoney(cart.effectiveDiscount)}</dd>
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
                disabled={cart.items.filter((i) => !i.pending).length === 0 || cart.pendingCount > 0}
                onClick={() => void doCheckout()}
              >
                Complete sale · {formatMoney(cart.total)}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
