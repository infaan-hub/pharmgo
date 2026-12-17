"use client";

// Sales directory with search/status filters + cancel & restock.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useSales } from "@/hooks/useSales";
import { apiGet, apiPatch, errorMessage } from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";

export default function SalesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [status, setStatus] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [pharmacyId, setPharmacyId] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);

  React.useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const { data, loading, error, refresh } = useSales({
    status: status || undefined,
    search: debouncedSearch || undefined,
    pharmacy_id: pharmacyId || undefined,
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

  const headCls = "h-7 px-1.5 text-[9px] sm:h-10 sm:px-4 sm:text-xs";
  const cellCls = "px-1.5 py-1.5 text-[10px] sm:px-4 sm:py-3 sm:text-sm";

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1400px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Sales</h1>
          <p className="mt-1 text-sm text-muted">
            Completed POS sales for your pharmacy. Managers can cancel a sale to restock it.
          </p>
        </div>
        {canCancel ? (
          <Link href={portalHref(user?.role, "/sales/return")}>
            <Button size="sm" variant="secondary">
              Sale returns/refunds
            </Button>
          </Link>
        ) : null}
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer, control #, or sale #…"
          aria-label="Search sales"
          className="flex-1"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-44" aria-label="Status filter">
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="pending_payment">Pending payment</option>
          <option value="refunded">Refunded</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        {admin ? (
          <Select
            value={pharmacyId}
            onChange={(e) => {
              setPharmacyId(e.target.value);
              setScopePharmacyId(e.target.value || "all");
            }}
            className="sm:w-48"
            aria-label="Pharmacy filter"
          >
            <option value="">All pharmacies</option>
            {pharmacies.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}{" "}
          <button type="button" className="font-semibold underline" onClick={refresh}>
            Retry
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <SkeletonText lines={6} />
      ) : (data?.results?.length ?? 0) === 0 ? (
        <EmptyState title="No sales yet" subtitle="Completed POS sales will appear here." />
      ) : (
        <div className="overflow-hidden rounded-[22px] border border-border bg-background shadow-sm">
          <Table className="min-w-[340px] text-[10px] sm:min-w-full sm:text-sm">
            <TableHead>
              <Th className={headCls}>Order</Th>
              <Th className={headCls}>Customer</Th>
              <Th className={`${headCls} hidden sm:table-cell`}>Control #</Th>
              <Th className={`${headCls} text-right`}>Total</Th>
              <Th className={headCls}>Payment</Th>
              <Th className={headCls}>Status</Th>
              <Th className={`${headCls} hidden text-right sm:table-cell`}>Date</Th>
              <Th className={`${headCls} text-right`}>Actions</Th>
            </TableHead>
            <tbody>
              {data!.results.map((sale) => (
                <TableRow key={sale.id}>
                  <Td className={`${cellCls} whitespace-nowrap font-mono text-[10px] font-semibold sm:text-sm`}>
                    <Link href={portalHref(user?.role, `/sales/${sale.id}`)} className="text-primary hover:underline">
                      #{sale.id}
                    </Link>
                  </Td>
                  <Td className={`${cellCls} max-w-[72px] truncate sm:max-w-none`}>
                    {sale.customer_full_name}
                  </Td>
                  <Td className={`${cellCls} hidden whitespace-nowrap font-mono text-[10px] text-muted sm:table-cell sm:text-xs`}>
                    {sale.control_number ?? "—"}
                  </Td>
                  <Td className={`${cellCls} text-right font-semibold tabular-nums`}>
                    {formatMoney(sale.grand_total)}
                  </Td>
                  <Td className={cellCls}>
                    <span className="capitalize">{sale.payment_method.replace(/_/g, " ")}</span>
                    {sale.payment_status ? (
                      <span className="block text-[10px] text-muted sm:text-xs">{sale.payment_status}</span>
                    ) : null}
                  </Td>
                  <Td className={cellCls}><StatusBadge status={sale.status} /></Td>
                  <Td className={`${cellCls} hidden whitespace-nowrap text-muted sm:table-cell`}>
                    {formatBusinessDateTime(sale.created_at)}
                  </Td>
                  <Td className={`${cellCls} text-right`}>
                    <div className="flex justify-end gap-1">
                      <Link href={portalHref(user?.role, `/receipt/${sale.id}`)}>
                        <Button size="sm" variant="ghost">Receipt</Button>
                      </Link>
                      {canCancel && sale.status !== "cancelled" && sale.status !== "refunded" ? (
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
        </div>
      )}

      {data && data.count > 0 ? (
        <p className="flex items-center justify-between text-xs text-muted">
          <span>
            Showing {data.results.length} of {data.count} sale(s)
          </span>
          <Badge tone="neutral">{data.count} total</Badge>
        </p>
      ) : null}
    </div>
  );
}
