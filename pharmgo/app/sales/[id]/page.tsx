"use client";

// Sale detail: items, customer snapshot, payment, cancel & restock.

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { fetchSale } from "@/hooks/useSales";
import { apiPatch, errorMessage } from "@/lib/api";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { formatPackageSummary } from "@/lib/package-quantity";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { SaleDTO } from "@/types/api";

export default function SaleDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [sale, setSale] = React.useState<SaleDTO | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const role = normalizeRole(user?.role);
  const canCancel = role === "manager" || role === "admin";

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setSale(await fetchSale(params.id));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const cancel = async () => {
    if (!window.confirm(`Cancel sale #${params.id}? Items will be restocked and labels released.`)) return;
    try {
      await apiPatch(`/api/sales/${params.id}/`, { status: "cancelled" });
      toast("Sale cancelled and restocked.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!sale) {
    return (
      <Card className="border-danger/30">
        <CardContent className="py-10 text-center text-sm text-red-100">
          {error ?? "Sale not found."}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1200px] space-y-6">
      <PageHeader
        eyebrow="Sale"
        title={`Sale #${sale.id}`}
        description={`${formatBusinessDateTime(sale.created_at)} · ${sale.cashier_name ?? "POS"}`}
        actions={
          <>
            <Link href={portalHref(user?.role, `/receipt/${sale.id}`)}>
              <Button variant="secondary">Receipt</Button>
            </Link>
            <Link href={portalHref(user?.role, "/sales")}>
              <Button variant="ghost">All sales</Button>
            </Link>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={sale.status} />
        <span className="text-sm text-muted">
          {sale.payment_method.replace(/_/g, " ")}
          {sale.payment_status ? ` · payment ${sale.payment_status}` : ""}
          {sale.control_number ? ` · ${sale.control_number}` : ""}
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="Items" subtitle="Prices snapshot at sale time" />
          <Table>
            <TableHead>
              <Th>Medicine</Th><Th>Qty</Th><Th>Unit price</Th><Th className="text-right">Total</Th>
            </TableHead>
            <tbody>
              {sale.items.map((item) => {
                const packageSummary = formatPackageSummary(
                  item.quantity,
                  item.package_size,
                  item.unit_of_measure,
                );
                return (
                <TableRow key={item.id}>
                  <Td>
                    <span className="font-medium text-foreground">{item.medicine_name ?? "Medicine"}</span>
                    <span className="block text-xs text-faint">{item.barcode}</span>
                  </Td>
                  <Td>
                    {item.quantity}
                    {packageSummary ? (
                      <span className="block text-xs font-medium text-primary">
                        {packageSummary}
                      </span>
                    ) : null}
                  </Td>
                  <Td>{formatMoney(item.price)}</Td>
                  <Td className="text-right font-semibold">{formatMoney(item.total)}</Td>
                </TableRow>
                );
              })}
            </tbody>
          </Table>
          <CardContent className="space-y-1.5 border-t border-white/[0.07] py-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Subtotal</span>
              <span>{formatMoney(sale.subtotal)}</span>
            </div>
            {Number(sale.discount) > 0 ? (
              <div className="flex justify-between">
                <span className="text-muted">Discount</span>
                <span className="text-warning">-{formatMoney(sale.discount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-base font-bold">
              <span>Total</span>
              <span>{formatMoney(sale.grand_total)}</span>
            </div>
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Customer" />
            <CardContent className="space-y-2 py-4 text-sm">
              <p className="font-semibold text-foreground">{sale.customer_full_name}</p>
              {sale.customer_phone ? <p className="text-muted">{sale.customer_phone}</p> : null}
              {sale.customer_email ? <p className="text-muted">{sale.customer_email}</p> : null}
              {sale.customer_address ? <p className="text-muted">{sale.customer_address}</p> : null}
              {sale.prescription_id ? (
                <p className="text-xs text-faint">Prescription Rx #{sale.prescription_id} attached</p>
              ) : null}
            </CardContent>
          </Card>

          {canCancel && sale.status !== "cancelled" ? (
            <Card className="border-danger/25">
              <CardHeader title="Cancel sale" subtitle="Restocks every item and releases its labels." />
              <CardContent className="py-4">
                <Button variant="danger" className="w-full" onClick={() => void cancel()}>
                  Cancel &amp; restock sale
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
