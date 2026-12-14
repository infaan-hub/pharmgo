"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useDashboard, type DashboardRange } from "@/hooks/useDashboard";
import { apiGet } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/format";
import { portalHref, isAdminRole } from "@/lib/auth/roles";
import type { Pharmacy } from "@/types/api";
import { cn } from "@/lib/utils";

const RANGES: Array<{ value: DashboardRange; label: string }> = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

export type DashboardVariant = "admin" | "manager" | "dispenser" | "viewer";

const TITLES: Record<DashboardVariant, { eyebrow: string; title: string }> = {
  admin: { eyebrow: "Platform overview", title: "All pharmacies" },
  manager: { eyebrow: "Pharmacy Manager", title: "My pharmacy today" },
  dispenser: { eyebrow: "Dispenser", title: "Counter overview" },
  viewer: { eyebrow: "Overview", title: "Pharmacy overview" },
};

function MetricCard({
  label,
  value,
  change,
  accent = false,
}: {
  label: string;
  value: string;
  change?: number;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-full flex-col rounded-2xl border border-white/[0.07] bg-[#2a2a2e] p-3 sm:p-4",
        accent && "border-primary/30 bg-primary/[0.07]",
      )}
    >
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <p className="mt-2 font-display text-lg font-semibold leading-none tracking-tight text-white tabular-nums sm:text-2xl">
        {value}
      </p>
      {change !== undefined ? (
        <p
          className={cn(
            "mt-2 text-[10px] leading-snug sm:text-[11px]",
            change > 0 ? "text-success" : change < 0 ? "text-danger" : "text-muted",
          )}
        >
          {change > 0 ? "▲" : change < 0 ? "▼" : "■"} {Math.abs(change)}% vs previous period
        </p>
      ) : null}
    </div>
  );
}

export function DashboardPageView({ variant }: { variant: DashboardVariant }) {
  const { user } = useAuth();
  const [range, setRange] = React.useState<DashboardRange>("today");
  const [pharmacyId, setPharmacyId] = React.useState<string>("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const admin = isAdminRole(user?.role);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const { data, loading, error, refresh } = useDashboard(
    range,
    pharmacyId || undefined,
  );

  const trend = data?.trend ?? [];
  const maxRevenue = Math.max(1, ...trend.map((t) => t.revenue));

  return (
    <div>
      <PageHeader
        eyebrow={TITLES[variant].eyebrow}
        title={TITLES[variant].title}
        description="Sales, profit, and stock for your pharmacy — in the Africa/Dar_es_Salaam business day."
        actions={
          <>
            {admin ? (
              <Select
                value={pharmacyId}
                onChange={(e) => setPharmacyId(e.target.value)}
                className="w-52"
                aria-label="Pharmacy scope"
              >
                <option value="">All pharmacies</option>
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            ) : null}
            <div className="flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
              {RANGES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRange(r.value)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    range === r.value
                      ? "bg-primary text-white"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </>
        }
      />

      {error ? (
        <Card className="mb-5 border-danger/30">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="text-sm text-red-100">{error}</p>
            <Button size="sm" variant="secondary" onClick={refresh}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-4">
            <MetricCard
              label="Revenue"
              value={formatMoney(data.metrics.revenue)}
              change={data.metrics.revenue_change_pct}
              accent
            />
            <MetricCard
              label="Sales"
              value={String(data.metrics.sales_count)}
              change={data.metrics.sales_change_pct}
            />
            <MetricCard
              label="Gross profit"
              value={formatMoney(data.metrics.gross_profit)}
              change={data.metrics.profit_change_pct}
            />
            <MetricCard
              label="Average basket"
              value={formatMoney(data.metrics.average_basket)}
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Sales trend"
                subtitle="Confirmed revenue per period (business timezone)"
              />
              <CardContent>
                {trend.length === 0 ? (
                  <EmptyState title="No sales yet" subtitle="Completed POS sales will chart here." />
                ) : (
                  <div className="flex h-44 items-end gap-1.5 overflow-x-auto pb-1">
                    {trend.map((point) => (
                      <div
                        key={point.label}
                        className="group flex min-w-6 flex-1 flex-col items-center gap-1.5"
                        title={`${point.label}: ${formatMoney(point.revenue)} (${point.sales} sale${point.sales === 1 ? "" : "s"})`}
                      >
                        <div
                          className="chart-bar w-full rounded-t-lg bg-primary/80 transition group-hover:bg-primary"
                          style={{
                            height: `${Math.max(4, Math.round((point.revenue / maxRevenue) * 128))}px`,
                          }}
                        />
                        <span className="max-w-full truncate text-[10px] text-faint">
                          {point.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Inventory" subtitle="Active medicines" />
              <CardContent className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted">Medicines</span>
                  <strong className="font-display text-2xl">{data.inventory.medicines}</strong>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted">Units in stock</span>
                  <strong className="font-display text-2xl">{data.inventory.units_in_stock}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Low stock (≤10)</span>
                  <Badge tone={data.inventory.low_stock > 0 ? "warning" : "neutral"}>
                    {data.inventory.low_stock}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted">Out of stock</span>
                  <Badge tone={data.inventory.out_of_stock > 0 ? "danger" : "neutral"}>
                    {data.inventory.out_of_stock}
                  </Badge>
                </div>
                {data.low_stock_items.length > 0 ? (
                  <div className="border-t border-white/[0.06] pt-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                      Lowest now
                    </p>
                    <ul className="space-y-1.5">
                      {data.low_stock_items.map((item) => (
                        <li key={item.id} className="flex items-center justify-between text-sm">
                          <Link
                            href={portalHref(user?.role, `/medicines/${item.id}`)}
                            className="truncate text-foreground hover:text-primary"
                          >
                            {item.name}
                          </Link>
                          <Badge tone={item.quantity === 0 ? "danger" : "warning"}>
                            {item.quantity} left
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card>
              <CardHeader title="Payment methods" subtitle="Confirmed revenue mix" />
              <CardContent>
                {data.payment_methods.length === 0 ? (
                  <EmptyState title="No payments" subtitle="Confirmed payments will appear here." />
                ) : (
                  <ul className="space-y-3">
                    {data.payment_methods.map((m) => (
                      <li key={m.method} className="flex items-center justify-between text-sm">
                        <span className="capitalize text-foreground">
                          {m.method.replace(/_/g, " ")}
                        </span>
                        <span className="text-muted">
                          {formatMoney(m.revenue)} · {m.sales} sale{m.sales === 1 ? "" : "s"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Top sellers" subtitle="By units sold" />
              <CardContent>
                {data.top_sellers.length === 0 ? (
                  <EmptyState title="No sales yet" subtitle="Best sellers will rank here." />
                ) : (
                  <ol className="space-y-3">
                    {data.top_sellers.map((item, idx) => (
                      <li key={item.medicine_id} className="flex items-center gap-3 text-sm">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">{item.medicine_name}</p>
                          <p className="text-xs text-faint">{item.quantity} unit(s)</p>
                        </div>
                        <span className="font-semibold text-foreground">
                          {formatMoney(item.revenue)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Profitability" subtitle="Margin by medicine" />
              <CardContent>
                {data.profitability.length === 0 ? (
                  <EmptyState title="No margin data" subtitle="Profit needs cost prices on medicines." />
                ) : (
                  <ul className="space-y-3">
                    {data.profitability.slice(0, 5).map((row) => (
                      <li key={row.medicine_id} className="text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-foreground">
                            {row.medicine_name}
                          </span>
                          <span className={row.profit >= 0 ? "font-semibold text-success" : "font-semibold text-danger"}>
                            {formatMoney(row.profit)}
                          </span>
                        </div>
                        <p className="text-xs text-faint">
                          {row.margin_pct}% margin · {row.quantity} sold
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader
              title="Recent sales"
              subtitle="Latest POS activity in this period"
              action={
                <Link href={portalHref(user?.role, "/sales")}>
                  <Button size="sm" variant="secondary">View all sales</Button>
                </Link>
              }
            />
            {data.recent_sales.length === 0 ? (
              <EmptyState title="No recent sales" subtitle="Sales from the POS terminal will appear here." />
            ) : (
              <Table>
                <TableHead>
                  <Th>Sale</Th><Th>Customer</Th><Th>Cashier</Th><Th>Items</Th><Th>Status</Th><Th className="text-right">Total</Th>
                </TableHead>
                <tbody>
                  {data.recent_sales.map((sale) => (
                    <TableRow key={sale.id}>
                      <Td>
                        <Link
                          href={portalHref(user?.role, `/sales/${sale.id}`)}
                          className="font-semibold text-primary hover:underline"
                        >
                          #{sale.id}
                        </Link>
                        {sale.control_number ? (
                          <span className="block text-[11px] text-faint">{sale.control_number}</span>
                        ) : null}
                      </Td>
                      <Td>{sale.customer_name}</Td>
                      <Td>{sale.cashier_name ?? "—"}</Td>
                      <Td>{sale.item_count}</Td>
                      <Td><Badge tone={sale.status === "cancelled" ? "danger" : "success"}>{sale.status}</Badge></Td>
                      <Td className="text-right font-semibold">{formatMoney(sale.total)}</Td>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
