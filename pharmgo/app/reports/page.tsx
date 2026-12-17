"use client";

// End-of-day Z-Report & gross-profit analytics (manager/admin).

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet } from "@/lib/api";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { PrinterIcon } from "@/components/ui/icons";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import { isAdminRole } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import type { Pharmacy, ReportsResponse } from "@/types/api";
import { cn } from "@/lib/utils";

type Range = "today" | "week" | "month" | "year";
const RANGES: Array<{ value: Range; label: string }> = [
  { value: "today", label: "Today (Z-Report)" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

export default function ReportsPage() {
  const { user } = useAuth();
  const admin = isAdminRole(user?.role);
  const [range, setRange] = React.useState<Range>("today");
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } = usePharmacyScope();
  const [pharmacyId, setPharmacyId] = React.useState("");

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [report, setReport] = React.useState<ReportsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ range });
    if (pharmacyId) qs.set("pharmacy_id", pharmacyId);
    apiGet<ReportsResponse>(`/api/reports/?${qs.toString()}`, { bypassCache: true })
      .then((d) => {
        if (!cancelled) {
          setReport(d);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the report. Please retry.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, pharmacyId]);

  const z = report?.z_report;

  return (
    <div className="report-zoom-panel mobile-zoom-panel mx-auto w-full max-w-[1360px] space-y-5 print:text-black">
      <PageHeader
        eyebrow="Reports"
        title="Z-Report & profit"
        description="End-of-day totals and gross profit in the Africa/Dar_es_Salaam business day. Only completed, paid sales count as revenue."
        actions={
          <>
            {admin ? (
              <Select value={pharmacyId} onChange={(e) => { setPharmacyId(e.target.value); setScopePharmacyId(e.target.value || "all"); }} className="w-52 print:hidden" aria-label="Pharmacy scope">
                <option value="">All pharmacies</option>
                {pharmacies.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            ) : null}
            <div className="flex rounded-xl border border-white/10 bg-white/[0.04] p-1 print:hidden">
              {RANGES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRange(r.value)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    range === r.value ? "bg-primary text-canvas" : "text-muted hover:text-foreground",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <Button variant="secondary" onClick={() => window.print()}>
              <PrinterIcon size={16} /> Print
            </Button>
          </>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      {loading && !report ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : report && z ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {[
              { label: "Gross revenue", value: formatMoney(z.revenue) },
              { label: "Gross profit", value: formatMoney(z.gross_profit) },
              { label: "Gross margin", value: `${z.gross_margin_pct}%` },
              { label: "Sales", value: String(z.sales_count) },
            ].map((m) => (
              <Card key={m.label}>
                <CardContent className="py-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-faint">{m.label}</p>
                  <p className="mt-2 font-display text-2xl font-bold text-foreground sm:text-3xl">{m.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="mt-4">
            <CardHeader title="Z-Report breakdown" subtitle="Payment method totals for the selected period" />
            <CardContent className="space-y-1.5 py-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">Units sold</span>
                <span className="font-medium">{z.units_sold}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Discounts given</span>
                <span className="font-medium text-warning">-{formatMoney(z.discounts_given)}</span>
              </div>
              {z.payment_methods.map((pm) => (
                <div key={pm.method} className="flex justify-between">
                  <span className="capitalize text-muted">{pm.method.replace(/_/g, " ")}</span>
                  <span className="font-medium">
                    {formatMoney(pm.revenue)} · {pm.sales} sale{pm.sales === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Cashier activity" subtitle="Confirmed revenue per staff member" />
              {report.cashier_activity.length === 0 ? (
                <EmptyState title="No sales in period" subtitle="Cashier totals will appear here." />
              ) : (
                <Table>
                  <TableHead>
                    <Th>Cashier</Th><Th>Role</Th><Th>Sales</Th><Th className="text-right">Revenue</Th>
                  </TableHead>
                  <tbody>
                    {report.cashier_activity.map((row) => (
                      <TableRow key={row.user_id}>
                        <Td className="font-medium text-foreground">{row.name}</Td>
                        <Td><Badge>{row.role}</Badge></Td>
                        <Td>{row.sales_count}</Td>
                        <Td className="text-right font-semibold">{formatMoney(row.revenue)}</Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>

            <Card>
              <CardHeader title="Medicine profitability" subtitle="Revenue, cost, and margin — top movers" />
              {report.profitability.items.length === 0 ? (
                <EmptyState title="No margin data" subtitle="Set cost prices on medicines to see profit." />
              ) : (
                <Table>
                  <TableHead>
                    <Th>Medicine</Th><Th>Sold</Th><Th>Margin</Th><Th className="text-right">Profit</Th>
                  </TableHead>
                  <tbody>
                    {report.profitability.items.map((row) => (
                      <TableRow key={row.medicine_id}>
                        <Td className="font-medium text-foreground">{row.medicine_name}</Td>
                        <Td>{row.quantity}</Td>
                        <Td>
                          <Badge tone={row.margin_pct >= 0 ? "success" : "danger"}>{row.margin_pct}%</Badge>
                        </Td>
                        <Td className="text-right font-semibold">{formatMoney(row.profit)}</Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </div>

          {report.dead_stock ? (
            <Card className="mt-4">
              <CardHeader
                title="Dead stock"
                subtitle={`In stock but unsold for ${report.dead_stock.threshold_days}+ days. Managers are notified daily when it exists.`}
                action={
                  <Badge tone={report.dead_stock.totals.count > 0 ? "warning" : "success"}>
                    {report.dead_stock.totals.count} item(s) ·{" "}
                    {formatMoney(report.dead_stock.totals.stock_value)}
                  </Badge>
                }
              />
              {report.dead_stock.items.length === 0 ? (
                <EmptyState
                  title="No dead stock"
                  subtitle="Every in-stock medicine sold recently."
                />
              ) : (
                <Table>
                  <TableHead>
                    <Th>Medicine</Th><Th>Barcode</Th><Th>Stock</Th><Th>Value</Th><Th className="text-right">Last sold</Th>
                  </TableHead>
                  <tbody>
                    {report.dead_stock.items.map((row) => (
                      <TableRow key={row.medicine_id}>
                        <Td className="font-medium text-foreground">{row.medicine_name}</Td>
                        <Td className="font-mono text-xs text-muted">{row.barcode}</Td>
                        <Td>{row.stock}</Td>
                        <Td className="font-semibold">{formatMoney(row.stock_value)}</Td>
                        <Td className="text-right text-muted">
                          {row.last_sold_at ? formatBusinessDateTime(row.last_sold_at) : "Never sold"}
                        </Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          ) : null}

        </>
      ) : null}
    </div>
  );
}
