"use client";

// Sales directory with cancel & restock.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useSales } from "@/hooks/useSales";
import { apiPatch, errorMessage } from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";

export default function SalesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [status, setStatus] = React.useState("");
  const { data, loading, error, refresh } = useSales({
    status: status || undefined,
  });
  const role = normalizeRole(user?.role);
  const canCancel = role === "manager" || role === "admin";

  const cancel = async (id: string) => {
    if (!window.confirm(`Cancel sale #${id}? Items will be restocked and labels released.`)) return;
    try {
      await apiPatch(`/api/sales/${id}/`, { status: "cancelled" });
      toast("Sale cancelled and restocked.");
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Point of Sale"
        title="Sales"
        description="Completed POS sales for your pharmacy. Managers can cancel a sale to restock it."
        actions={
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-48" aria-label="Status filter">
            <option value="">All statuses</option>
            <option value="completed">Completed</option>
            <option value="pending_payment">Pending payment</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonText key={i} className="h-10" />
            ))}
          </CardContent>
        ) : (data?.results?.length ?? 0) === 0 ? (
          <EmptyState title="No sales yet" subtitle="Completed POS sales will appear here." />
        ) : (
          <Table>
            <TableHead>
              <Th>Sale</Th><Th>Customer</Th><Th>Cashier</Th><Th>Payment</Th><Th>Status</Th><Th className="text-right">Total</Th><Th />
            </TableHead>
            <tbody>
              {data!.results.map((sale) => (
                <TableRow key={sale.id}>
                  <Td>
                    <Link href={portalHref(user?.role, `/sales/${sale.id}`)} className="font-semibold text-primary hover:underline">
                      #{sale.id}
                    </Link>
                    <span className="block text-xs text-faint">
                      {formatBusinessDateTime(sale.created_at)}
                    </span>
                  </Td>
                  <Td>{sale.customer_full_name}</Td>
                  <Td>{sale.cashier_name ?? "—"}</Td>
                  <Td>
                    <span className="capitalize">{sale.payment_method.replace(/_/g, " ")}</span>
                    {sale.payment_status ? (
                      <span className="block text-xs text-faint">{sale.payment_status}</span>
                    ) : null}
                  </Td>
                  <Td><StatusBadge status={sale.status} /></Td>
                  <Td className="text-right font-semibold">{formatMoney(sale.grand_total)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Link href={portalHref(user?.role, `/receipt/${sale.id}`)}>
                        <Button size="sm" variant="ghost">Receipt</Button>
                      </Link>
                      {canCancel && sale.status !== "cancelled" ? (
                        <Button size="sm" variant="danger" onClick={() => void cancel(sale.id)}>
                          Cancel
                        </Button>
                      ) : null}
                    </div>
                  </Td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
        {data && data.count > data.results.length ? (
          <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-faint">
            Showing {data.results.length} of {data.count} sale(s).
          </p>
        ) : null}
        {data && data.count > 0 ? (
          <p className="sr-only">
            <Badge>{data.count} total</Badge>
          </p>
        ) : null}
      </Card>
    </div>
  );
}
