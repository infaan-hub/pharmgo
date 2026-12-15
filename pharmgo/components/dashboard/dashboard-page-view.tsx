"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useDashboard, type DashboardRange } from "@/hooks/useDashboard";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import {
  formatBusinessDateTime,
  formatCount,
  formatMoney,
  formatMoneyAdaptive,
} from "@/lib/format";
import {
  ChartLegend,
  MiniBars,
  Sparkline,
  StackedBar,
  type MiniChartSegment,
} from "@/components/dashboard/mini-charts";
import { isDispenserRole, isManagerOnlyRole, portalHref } from "@/lib/auth/roles";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { PharmacyScopeSelect } from "@/components/admin/pharmacy-scope-select";
import { PharmacySummary } from "@/components/admin/pharmacy-summary";
import { PharmacyBrand } from "@/components/supermarket/pharmacy-brand";
import { cn } from "@/lib/utils";

export type DashboardVariant = "admin" | "manager" | "dispenser" | "viewer";

function DeltaPill({ change }: { change: number }) {
  if (change === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-1 text-[11px] font-semibold tabular-nums text-muted">
        No change
      </span>
    );
  }
  const positive = change > 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums",
        positive
          ? "bg-[#4caf50]/10 text-[#7ed784]"
          : "bg-[#e53935]/10 text-[#ff8a80]",
      )}
    >
      {positive ? "▲" : "▼"} {Math.abs(change).toFixed(1)}%
    </span>
  );
}

function KpiCard({
  label,
  value,
  title,
  delta,
  chart,
  footer,
}: {
  label: string;
  value: string;
  title?: string;
  delta?: number;
  chart: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-white/[0.07] bg-[#2a2a2e] p-3 sm:p-4">
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
        {label}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p
          className="font-display text-lg font-semibold leading-none tracking-tight text-white tabular-nums sm:text-2xl"
          title={title}
        >
          {value}
        </p>
        {delta !== undefined ? <DeltaPill change={delta} /> : null}
      </div>
      <div className="mt-2 flex-1 sm:mt-3">{chart}</div>
      <p className="mt-2 text-[10px] leading-snug text-muted sm:mt-2.5 sm:text-[11px]">
        {footer}
      </p>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} action={action} />
      {children}
    </Card>
  );
}

export function DashboardPageView({ variant }: { variant: DashboardVariant }) {
  const { user } = useAuth();
  const [range, setRange] = React.useState<DashboardRange>("today");
  const { pharmacyId: scopePharmacyId } = usePharmacyScope();

  const hideIntro = variant === "manager" || variant === "dispenser";
  const hideActivitySections = variant === "manager" || variant === "dispenser";
  const compactLayout = variant === "admin";

  const scopedPharmacyId =
    variant === "admin" && scopePharmacyId !== "all"
      ? scopePharmacyId
      : (isDispenserRole(user?.role) || isManagerOnlyRole(user?.role)) &&
          user?.pharmacy_id
        ? user.pharmacy_id
        : undefined;

  const { data, loading, refreshing, error, lastUpdated, refresh } =
    useDashboard(range, scopedPharmacyId);
  void loading;

  const userName =
    user?.full_name?.trim().split(/\s+/)[0] || user?.username || null;

  if (!data && loading) {
    return (
      <div className="mx-auto w-full max-w-[1360px] space-y-5">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto w-full max-w-[1360px] space-y-5">
        <EmptyState
          title="Unable to load dashboard"
          description={error ?? "No dashboard data was returned."}
          action={
            <Button variant="secondary" onClick={refresh}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const trend = data.trend ?? [];
  const maxRevenue = Math.max(1, ...trend.map((t) => t.revenue));
  const comparisonLabel =
    range === "today"
      ? "vs yesterday"
      : range === "week"
        ? "vs last week"
        : range === "month"
          ? "vs last month"
          : "vs last year";
  const lowOnly = Math.max(
    0,
    data.inventory.low_stock - data.inventory.out_of_stock,
  );
  const healthy = Math.max(0, data.inventory.medicines - data.inventory.low_stock);
  const stockSegments: MiniChartSegment[] = [
    { label: "Healthy", value: healthy, color: "#4caf50" },
    { label: "Low", value: lowOnly, color: "#f59e0b" },
    { label: "Out", value: data.inventory.out_of_stock, color: "#ef4444" },
  ];
  const stockTotal = Math.max(
    data.inventory.medicines,
    healthy + lowOnly + data.inventory.out_of_stock,
  );

  const inventoryPanel = (
    <Panel title="Inventory" subtitle="Active medicines and stock health">
      <CardContent className="space-y-3 py-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted">Medicines</span>
          <strong className="font-display text-xl tabular-nums text-white">
            {formatCount(data.inventory.medicines)}
          </strong>
        </div>
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted">Units in stock</span>
          <strong className="font-display text-xl tabular-nums text-white">
            {formatCount(data.inventory.units_in_stock)}
          </strong>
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
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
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
    </Panel>
  );

  const topSellersPanel = (
    <Panel title="Top sellers" subtitle="By units sold this period">
      <CardContent className="py-4">
        {data.top_sellers.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">No sales yet.</p>
        ) : (
          <ol className="space-y-3">
            {data.top_sellers.map((item, idx) => (
              <li key={item.medicine_id} className="flex items-center gap-3 text-sm">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">{item.medicine_name}</p>
                  <p className="text-xs text-faint">{formatCount(item.quantity)} unit(s)</p>
                </div>
                <span className="font-semibold tabular-nums text-foreground">
                  {formatMoney(item.revenue)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Panel>
  );

  const stockActivityPanel = (
    <Panel title="Stock activity" subtitle="Latest movements">
      <CardContent className="py-4">
        {(data.recent_movements ?? []).length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">No recent movements.</p>
        ) : (
          <ul className="space-y-3">
            {(data.recent_movements ?? []).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{m.medicine_name}</p>
                  <p className="text-xs text-faint">
                    {m.movement_type.replace(/_/g, " ")} · {formatBusinessDateTime(m.date)}
                  </p>
                </div>
                <Badge
                  tone={
                    m.movement_type === "IN" || m.movement_type === "ADJUSTMENT_IN"
                      ? "success"
                      : m.movement_type === "COUNT"
                        ? "primary"
                        : "neutral"
                  }
                >
                  {m.quantity > 0 ? "+" : ""}
                  {m.quantity}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Panel>
  );

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-5">
      <DashboardHeader
        data={data}
        lastUpdated={lastUpdated}
        range={range}
        onRangeChange={setRange}
        refreshing={refreshing}
        onRefresh={refresh}
        userName={userName}
        hideIntro={hideIntro}
      />

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-danger/25 bg-danger-soft px-4 py-2.5">
          <p className="text-sm text-danger">{error}</p>
          <Button size="sm" variant="secondary" onClick={refresh}>
            Retry
          </Button>
        </div>
      ) : null}

      <div className="space-y-5 sm:space-y-6" aria-busy={refreshing}>
        {variant === "manager" || variant === "dispenser" ? <PharmacyBrand /> : null}
        {variant === "admin" ? (
          <>
            <PharmacyScopeSelect />
            <PharmacySummary />
          </>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 xl:grid-cols-4">
          <KpiCard
            label="Net sales"
            value={formatMoneyAdaptive(data.metrics.revenue)}
            title={formatMoney(data.metrics.revenue)}
            delta={data.metrics.revenue_change_pct}
            chart={
              <Sparkline
                values={trend.map((t) => t.revenue)}
                label={`Net sales trend: ${formatMoney(data.metrics.revenue)} from ${formatCount(data.metrics.sales_count)} confirmed sales.`}
              />
            }
            footer={comparisonLabel}
          />
          <KpiCard
            label="Sales"
            value={formatCount(data.metrics.sales_count)}
            delta={data.metrics.sales_change_pct}
            chart={
              <MiniBars
                values={trend.map((t) => t.sales)}
                label={`Sales by period bucket: ${formatCount(data.metrics.sales_count)} sales.`}
              />
            }
            footer={comparisonLabel}
          />
          <KpiCard
            label="Units sold"
            value={formatCount(data.metrics.units_sold)}
            delta={data.metrics.units_change_pct}
            chart={
              <Sparkline
                variant="line"
                values={trend.map((t) => t.units ?? 0)}
                label={`Units sold trend: ${formatCount(data.metrics.units_sold)} units.`}
              />
            }
            footer={comparisonLabel}
          />
          <KpiCard
            label="Active medicines"
            value={formatCount(data.inventory.medicines)}
            chart={
              <div className="space-y-2.5">
                <StackedBar
                  segments={stockSegments}
                  total={stockTotal}
                  label={`Active medicine health: ${formatCount(healthy)} healthy, ${formatCount(lowOnly)} low stock, ${formatCount(data.inventory.out_of_stock)} out of stock.`}
                />
                <ChartLegend segments={stockSegments} total={stockTotal} />
              </div>
            }
            footer={
              <span>{formatCount(data.inventory.units_in_stock)} units on hand</span>
            }
          />
        </div>

        {variant === "manager" && data.profitability.length > 0 ? (
          <Panel title="Product profitability" subtitle="Margin by medicine this period">
            <Table>
              <TableHead>
                <Th>Medicine</Th><Th className="text-right">Sold</Th><Th className="text-right">Revenue</Th><Th className="text-right">Profit</Th><Th className="text-right">Margin</Th>
              </TableHead>
              <tbody>
                {data.profitability.slice(0, 10).map((row) => (
                  <TableRow key={row.medicine_id}>
                    <Td className="font-medium text-foreground">{row.medicine_name}</Td>
                    <Td className="text-right tabular-nums">{row.quantity}</Td>
                    <Td className="text-right tabular-nums">{formatMoney(row.revenue)}</Td>
                    <Td className="text-right tabular-nums font-semibold">{formatMoney(row.profit)}</Td>
                    <Td className="text-right">
                      <Badge tone={row.margin_pct >= 0 ? "success" : "danger"}>{row.margin_pct}%</Badge>
                    </Td>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </Panel>
        ) : null}

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <Panel title="Sales trend" subtitle="Confirmed revenue per period (business timezone)">
            <CardContent className="py-4">
              {trend.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No sales yet — completed POS sales will chart here.</p>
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
                      <span className="max-w-full truncate text-[10px] text-faint">{point.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Panel>

          <Panel title="Revenue by method" subtitle="Sales revenue by payment method">
            <CardContent className="py-4">
              {data.payment_methods.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">No sales yet.</p>
              ) : (
                <ul className="space-y-3">
                  {data.payment_methods.map((m) => (
                    <li key={m.method} className="flex items-center justify-between text-sm">
                      <span className="capitalize text-foreground">{m.method.replace(/_/g, " ")}</span>
                      <span className="tabular-nums text-muted">
                        {formatMoney(m.revenue)} · {m.sales} sale{m.sales === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Panel>
        </div>

        {inventoryPanel}

        {hideActivitySections ? null : compactLayout ? (
          <div className="grid gap-5 xl:grid-cols-2">
            {topSellersPanel}
            {stockActivityPanel}
          </div>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <Panel
              title="Recent sales"
              subtitle="Latest POS activity in this period"
              action={
                <Link href={portalHref(user?.role, "/sales")}>
                  <Button size="sm" variant="secondary">View all sales</Button>
                </Link>
              }
            >
              {data.recent_sales.length === 0 ? (
                <CardContent className="py-4">
                  <p className="py-4 text-center text-sm text-muted">No recent sales in this period.</p>
                </CardContent>
              ) : (
                <Table>
                  <TableHead>
                    <Th>Sale</Th><Th>Customer</Th><Th>Cashier</Th><Th>Items</Th><Th>Status</Th><Th className="text-right">Total</Th>
                  </TableHead>
                  <tbody>
                    {data.recent_sales.map((sale) => (
                      <TableRow key={sale.id}>
                        <Td>
                          <Link href={portalHref(user?.role, `/sales/${sale.id}`)} className="font-semibold text-primary hover:underline">
                            #{sale.id}
                          </Link>
                          {sale.control_number ? (
                            <span className="block text-[11px] text-faint">{sale.control_number}</span>
                          ) : null}
                        </Td>
                        <Td>{sale.customer_name}</Td>
                        <Td>{sale.cashier_name ?? "—"}</Td>
                        <Td className="tabular-nums">{sale.item_count}</Td>
                        <Td><Badge tone={sale.status === "cancelled" ? "danger" : "success"}>{sale.status}</Badge></Td>
                        <Td className="text-right font-semibold tabular-nums">{formatMoney(sale.total)}</Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Panel>
            <div className="space-y-5">
              {topSellersPanel}
              {stockActivityPanel}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
