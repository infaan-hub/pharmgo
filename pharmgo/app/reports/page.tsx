"use client";

// Document-style Z-Report & gross-profit analytics (manager/admin) with a
// per-range PDF download of the report as a printable document.

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { DownloadIcon } from "@/components/ui/icons";
import {
  formatBusinessDate,
  formatBusinessDateTime,
  formatMoney,
} from "@/lib/format";
import { isAdminRole } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { downloadReportPdf } from "@/lib/report-pdf";
import type { Pharmacy, ReportsResponse } from "@/types/api";
import { cn } from "@/lib/utils";

type Range = "today" | "week" | "month" | "year";
const RANGES: Array<{ value: Range; label: string; short: string }> = [
  { value: "today", label: "Today (Z-Report)", short: "Today" },
  { value: "week", label: "This week", short: "This week" },
  { value: "month", label: "This month", short: "This month" },
  { value: "year", label: "This year", short: "This year" },
];

export default function ReportsPage() {
  const { user } = useAuth();
  const admin = isAdminRole(user?.role);
  const [range, setRange] = React.useState<Range>("today");
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [pharmacyId, setPharmacyId] = React.useState("");

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [ownPharmacyName, setOwnPharmacyName] = React.useState<string | null>(
    null,
  );
  const [report, setReport] = React.useState<ReportsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  React.useEffect(() => {
    if (admin) return;
    apiGet<{ name: string }>("/api/pharmacies/me", { bypassCache: true })
      .then((d) => setOwnPharmacyName(d.name))
      .catch(() => undefined);
  }, [admin]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ range });
    if (pharmacyId) qs.set("pharmacy_id", pharmacyId);
    apiGet<ReportsResponse>(`/api/reports/?${qs.toString()}`, {
      bypassCache: true,
    })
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

  const rangeMeta = RANGES.find((r) => r.value === range) ?? {
    value: range,
    label: range,
    short: range,
  };
  const pharmacyLabel = admin
    ? (pharmacies.find((p) => p.id === pharmacyId)?.name ?? "All pharmacies")
    : (ownPharmacyName ?? "Pharmacy");
  const z = report?.z_report;

  const download = async () => {
    if (!report) return;
    setDownloading(true);
    try {
      await downloadReportPdf(
        report,
        { rangeLabel: rangeMeta.label, pharmacyLabel },
        `pharmgo-z-report-${range}-${new Date().toISOString().slice(0, 10)}.pdf`,
      );
      setError(null);
    } catch {
      setError("Could not build the PDF. Please retry.");
    } finally {
      setDownloading(false);
    }
  };

  const summary = z
    ? [
        { label: "Gross revenue", value: formatMoney(z.revenue) },
        { label: "Gross profit", value: formatMoney(z.gross_profit) },
        { label: "Gross margin", value: `${z.gross_margin_pct}%` },
        { label: "Sales", value: String(z.sales_count) },
        { label: "Units sold", value: String(z.units_sold) },
        { label: "Discounts given", value: formatMoney(z.discounts_given) },
      ]
    : [];

  return (
    <div className="report-zoom-panel mobile-zoom-panel mx-auto w-full max-w-[1360px] space-y-5">
      <PageHeader
        eyebrow="Reports"
        title="Z-Report & profit"
        description="End-of-day totals and gross profit in the Africa/Dar_es_Salaam business day. Only completed, paid sales count as revenue."
        actions={
          <>
            {admin ? (
              <Select
                value={pharmacyId}
                onChange={(e) => {
                  setPharmacyId(e.target.value);
                  setScopePharmacyId(e.target.value || "all");
                }}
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
                      ? "bg-primary text-canvas"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <Button
              variant="secondary"
              onClick={() => void download()}
              loading={downloading}
              disabled={!report}
            >
              <DownloadIcon size={16} /> Download PDF
            </Button>
          </>
        }
      />

      {error ? (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">
          {error}
        </p>
      ) : null}

      {loading && !report ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : report && z ? (
        <article className="overflow-hidden rounded-[22px] border border-white/[0.07] bg-[#2a2a2e] shadow-card">
          {/* Document masthead */}
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-6 sm:py-5">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
                PharmGo
              </p>
              <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Z-Report & Profit
              </h2>
              <p className="mt-1 text-sm text-muted">
                {pharmacyLabel} · {rangeMeta.short}
              </p>
              <p className="mt-0.5 text-[11px] text-faint">
                Period {formatBusinessDate(report.period.start)} –{" "}
                {formatBusinessDate(report.period.end)}
              </p>
            </div>
            <div className="text-right text-[11px] leading-relaxed text-faint">
              <p className="font-semibold uppercase tracking-[0.14em] text-muted">
                Document report
              </p>
              <p>Generated {formatBusinessDateTime(new Date())}</p>
              <p>Africa/Dar_es_Salaam</p>
            </div>
          </header>

          {/* Summary strip */}
          <dl className="grid grid-cols-2 gap-px border-b border-white/[0.07] bg-white/[0.06] sm:grid-cols-3 lg:grid-cols-6">
            {summary.map((m) => (
              <div key={m.label} className="bg-[#2a2a2e] px-4 py-3 sm:px-5">
                <dt className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-faint">
                  {m.label}
                </dt>
                <dd className="mt-1 truncate font-display text-base font-bold tabular-nums text-foreground sm:text-lg">
                  {m.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* Payment methods */}
          <section className="border-b border-white/[0.07] px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  Payment methods
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  Confirmed revenue per method · average basket{" "}
                  {formatMoney(z.average_basket)}
                </p>
              </div>
            </div>
            {z.payment_methods.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No confirmed payments in this period.
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {z.payment_methods.map((pm) => (
                  <li
                    key={pm.method}
                    className="flex items-baseline justify-between gap-3 border-b border-dashed border-white/[0.06] pb-1.5 last:border-b-0"
                  >
                    <span className="capitalize text-muted">
                      {pm.method.replace(/_/g, " ")}
                    </span>
                    <span className="tabular-nums text-foreground">
                      {formatMoney(pm.revenue)}{" "}
                      <span className="text-xs text-faint">
                        · {pm.sales} sale{pm.sales === 1 ? "" : "s"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Cashier activity */}
          <section className="border-b border-white/[0.07] px-4 py-4 sm:px-6 sm:py-5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
              Cashier activity
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Confirmed revenue per staff member.
            </p>
            {report.cashier_activity.length === 0 ? (
              <EmptyState
                title="No sales in period"
                subtitle="Cashier totals will appear here."
              />
            ) : (
              <div className="mt-3">
                <Table>
                  <TableHead>
                    <Th>Cashier</Th>
                    <Th>Role</Th>
                    <Th>Sales</Th>
                    <Th className="text-right">Revenue</Th>
                  </TableHead>
                  <tbody>
                    {report.cashier_activity.map((row) => (
                      <TableRow key={row.user_id}>
                        <Td className="font-medium text-foreground">
                          {row.name}
                        </Td>
                        <Td>
                          <Badge>{row.role}</Badge>
                        </Td>
                        <Td>{row.sales_count}</Td>
                        <Td className="text-right font-semibold">
                          {formatMoney(row.revenue)}
                        </Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </section>

          {/* Medicine profitability */}
          <section className="border-b border-white/[0.07] px-4 py-4 sm:px-6 sm:py-5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
              Medicine profitability
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Revenue, cost, and margin — top movers.
            </p>
            {report.profitability.items.length === 0 ? (
              <EmptyState
                title="No margin data"
                subtitle="Set cost prices on medicines to see profit."
              />
            ) : (
              <div className="mt-3">
                <Table>
                  <TableHead>
                    <Th>Medicine</Th>
                    <Th>Sold</Th>
                    <Th>Margin</Th>
                    <Th className="text-right">Profit</Th>
                  </TableHead>
                  <tbody>
                    {report.profitability.items.map((row) => (
                      <TableRow key={row.medicine_id}>
                        <Td className="font-medium text-foreground">
                          {row.medicine_name}
                        </Td>
                        <Td>{row.quantity}</Td>
                        <Td>
                          <Badge
                            tone={row.margin_pct >= 0 ? "success" : "danger"}
                          >
                            {row.margin_pct}%
                          </Badge>
                        </Td>
                        <Td className="text-right font-semibold">
                          {formatMoney(row.profit)}
                        </Td>
                      </TableRow>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </section>

          {/* Dead stock */}
          {report.dead_stock ? (
            <section className="px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                    Dead stock
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    In stock but unsold for {report.dead_stock.threshold_days}+
                    days. Managers are notified daily when it exists.
                  </p>
                </div>
                <Badge
                  tone={
                    report.dead_stock.totals.count > 0 ? "warning" : "success"
                  }
                >
                  {report.dead_stock.totals.count} item(s) ·{" "}
                  {formatMoney(report.dead_stock.totals.stock_value)}
                </Badge>
              </div>
              {report.dead_stock.items.length === 0 ? (
                <EmptyState
                  title="No dead stock"
                  subtitle="Every in-stock medicine sold recently."
                />
              ) : (
                <div className="mt-3">
                  <Table>
                    <TableHead>
                      <Th>Medicine</Th>
                      <Th>Barcode</Th>
                      <Th>Stock</Th>
                      <Th>Value</Th>
                      <Th className="text-right">Last sold</Th>
                    </TableHead>
                    <tbody>
                      {report.dead_stock.items.map((row) => (
                        <TableRow key={row.medicine_id}>
                          <Td className="font-medium text-foreground">
                            {row.medicine_name}
                          </Td>
                          <Td className="font-mono text-xs text-muted">
                            {row.barcode}
                          </Td>
                          <Td>{row.stock}</Td>
                          <Td className="font-semibold">
                            {formatMoney(row.stock_value)}
                          </Td>
                          <Td className="text-right text-muted">
                            {row.last_sold_at
                              ? formatBusinessDateTime(row.last_sold_at)
                              : "Never sold"}
                          </Td>
                        </TableRow>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </section>
          ) : null}
        </article>
      ) : null}
    </div>
  );
}
