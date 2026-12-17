"use client";

// Returns desk step 1: enter the receipt control number, review the sale,
// then confirm the refund and continue to the per-item restock page.

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { SaleReturnState } from "@/types/api";

export default function SaleReturnPage() {
  const { user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const role = normalizeRole(user?.role);

  const [control, setControl] = React.useState("");
  const [state, setState] = React.useState<SaleReturnState | null>(null);
  const [lookupError, setLookupError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLookupError(null);
    setState(null);
    try {
      const data = await apiGet<SaleReturnState>(
        `/api/sales/return-lookup?control_number=${encodeURIComponent(control.trim())}`,
        { bypassCache: true },
      );
      setState(data);
    } catch (err) {
      // Control number not in the database: the return is cancelled.
      setLookupError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const confirmRefund = async () => {
    if (!state) return;
    setConfirming(true);
    try {
      await apiPost<SaleReturnState>(`/api/sales/${state.sale.id}/return`, {});
      toast("Refund confirmed. Return each item to stock on the next page.");
      router.push(portalHref(user?.role, `/sales/returned/${state.sale.id}`));
    } catch (err) {
      toast(errorMessage(err), "error");
      setConfirming(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-5">
      <Link
        href={portalHref(user?.role, "/sales")}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon size={16} />
        Back to sales
      </Link>

      <Card>
        <CardHeader
          title="Sale returns / refunds"
          subtitle="Enter the control number printed on the customer's receipt."
        />
        <CardContent className="py-4">
          <form onSubmit={lookup} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={control}
              onChange={(e) => setControl(e.target.value)}
              placeholder="e.g. ZN26121712345678"
              aria-label="Receipt control number"
              className="flex-1 font-mono"
              autoFocus
            />
            <Button type="submit" loading={loading} disabled={!control.trim()}>
              Find sale
            </Button>
          </form>
          {lookupError ? (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger"
            >
              {lookupError} The return was cancelled.
            </div>
          ) : null}
        </CardContent>
      </Card>

      {state ? (
        <Card>
          <CardHeader
            title={`Sale #${state.sale.id}`}
            subtitle={`${formatBusinessDateTime(state.sale.created_at)} · ${state.sale.cashier_name ?? "Unknown cashier"}`}
            action={<StatusBadge status={state.sale.status} />}
          />
          <CardContent className="space-y-4 py-4">
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-3 sm:justify-start">
                <dt className="text-faint">Customer</dt>
                <dd className="text-foreground">{state.sale.customer_full_name}</dd>
              </div>
              <div className="flex justify-between gap-3 sm:justify-start">
                <dt className="text-faint">Control #</dt>
                <dd className="font-mono text-foreground">{state.sale.control_number ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3 sm:justify-start">
                <dt className="text-faint">Payment</dt>
                <dd className="capitalize text-foreground">{state.sale.payment_method.replace(/_/g, " ")}</dd>
              </div>
              <div className="flex justify-between gap-3 sm:justify-start">
                <dt className="text-faint">Total</dt>
                <dd className="font-semibold text-foreground">{formatMoney(state.sale.grand_total)}</dd>
              </div>
            </dl>

            <div className="overflow-hidden rounded-xl border border-white/[0.08]">
              {state.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2 text-sm last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {item.medicine_name ?? "Medicine"}
                    </p>
                    <p className="text-xs text-faint">
                      {item.barcode ?? "no barcode"} · {item.quantity} ×{" "}
                      {formatMoney(item.price)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.returned ? (
                      <Badge tone="success">Returned</Badge>
                    ) : null}
                    <span className="font-semibold tabular-nums">
                      {formatMoney(item.total)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {state.sale.status === "cancelled" ? (
              <p className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
                This sale was cancelled and cannot be refunded.
              </p>
            ) : role !== "manager" && role !== "admin" ? (
              <p className="text-sm text-muted">
                Only a pharmacy manager or administrator can confirm a refund.
              </p>
            ) : state.refunded ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted">
                  This sale is already refunded.
                </p>
                <Link
                  href={portalHref(user?.role, `/sales/returned/${state.sale.id}`)}
                >
                  <Button size="sm" variant="secondary">
                    Continue returning items
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="flex justify-end">
                <Button
                  variant="danger"
                  loading={confirming}
                  onClick={() => void confirmRefund()}
                >
                  Confirm refund
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
