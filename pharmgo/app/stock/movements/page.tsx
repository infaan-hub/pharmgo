"use client";

// Stock movement ledger: every IN/OUT/COUNT/adjustment with actor + filters.

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { PrinterIcon } from "@/components/ui/icons";
import { formatBusinessDateTime } from "@/lib/format";
import type { Paginated, StockMovement } from "@/types/api";

const TYPES = [
  "",
  "IN",
  "OUT",
  "COUNT",
  "DAMAGED",
  "LOST",
  "EXPIRED",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
] as const;

export default function StockMovementsPage() {
  const [rows, setRows] = React.useState<StockMovement[]>([]);
  const [count, setCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [type, setType] = React.useState("");
  const [pharmacyId, setPharmacyId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [staff, setStaff] = React.useState<Array<{ id: string; name: string }>>([]);
  const [performedBy, setPerformedBy] = React.useState("");

  React.useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  // Deep link from admin management: ?pharmacy_id=<id>
  React.useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("pharmacy_id");
    if (initial && /^\d+$/.test(initial)) setPharmacyId(initial);
  }, []);

  React.useEffect(() => {
    apiGet<{ results: Array<{ id: string; name: string }> }>(
      "/api/stock/movements/staff/",
      { bypassCache: true },
    )
      .then((d) => setStaff(d.results ?? []))
      .catch(() => undefined);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams();
    qs.set("page_size", "100");
    if (type) qs.set("type", type);
    if (debounced) qs.set("search", debounced);
    if (performedBy) qs.set("performed_by_id", performedBy);
    if (pharmacyId) qs.set("pharmacy_id", pharmacyId);
    apiGet<Paginated<StockMovement>>(`/api/stock/movements/?${qs.toString()}`, {
      bypassCache: true,
    })
      .then((d) => {
        if (!cancelled) {
          setRows(d.results ?? []);
          setCount(d.count ?? 0);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [type, debounced, performedBy, pharmacyId]);

  const toneFor = (movementType: string) => {
    if (movementType === "IN" || movementType === "ADJUSTMENT_IN") return "success" as const;
    if (movementType === "OUT" || movementType === "ADJUSTMENT_OUT") return "warning" as const;
    if (movementType === "COUNT") return "primary" as const;
    return "danger" as const;
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Stock movements"
        description="The complete audit ledger — sales, receipts, counts, and write-offs with the acting staff member."
        actions={
          <Button variant="secondary" onClick={() => window.print()}>
            <PrinterIcon size={16} /> Print ledger
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:gap-2.5">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search medicine or barcode…"
          className="col-span-2 min-w-0 flex-1"
          aria-label="Search movements"
        />
        <Select value={type} onChange={(e) => setType(e.target.value)} className="min-w-0 sm:w-48" aria-label="Movement type">
          <option value="">All movement types</option>
          {TYPES.filter(Boolean).map((t) => (
            <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
          ))}
        </Select>
        <Select value={performedBy} onChange={(e) => setPerformedBy(e.target.value)} className="min-w-0 sm:w-44" aria-label="Performed by">
          <option value="">All staff</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </Select>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : null}

      <Card className="overflow-hidden">
        {loading ? (
          <CardContent className="space-y-2 py-3 sm:space-y-3 sm:py-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonText key={i} className="h-8 sm:h-10" />
            ))}
          </CardContent>
        ) : rows.length === 0 ? (
          <EmptyState title="No movements found" subtitle="Stock activity will appear here once sales and adjustments happen." />
        ) : (
          <>
            <ul className="divide-y divide-white/[0.06] sm:hidden">
              {rows.map((m) => {
                return (
                  <li key={m.id} className="space-y-2 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p
                        className="min-w-0 flex-1 whitespace-normal break-words font-medium text-foreground"
                        title={m.medicine_name ?? undefined}
                      >
                        {m.medicine_name ?? "Medicine"}
                      </p>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone={toneFor(m.movement_type)}>
                          {m.movement_type.replace(/_/g, " ")}
                        </Badge>
                        <span className="min-w-[2ch] text-right font-semibold tabular-nums">
                          {m.quantity}
                        </span>
                      </div>
                    </div>
                    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-2 gap-y-1 text-[11px]">
                      <dt className="text-faint">Date</dt>
                      <dd className="min-w-0 whitespace-normal break-words text-muted">
                        {formatBusinessDateTime(m.date)}
                      </dd>
                      <dt className="text-faint">By</dt>
                      <dd className="min-w-0 whitespace-normal break-words text-muted">
                        {m.performed_by_name ?? "—"}
                      </dd>
                      <dt className="text-faint">Barcode</dt>
                      <dd className="min-w-0 break-all text-muted">
                        {m.medicine_barcode ?? "—"}
                      </dd>
                    </dl>
                    {m.reference ? (
                      <p className="whitespace-normal break-words text-[11px] text-muted">
                        <span className="text-faint">Reference: </span>
                        {m.reference}
                      </p>
                    ) : null}
                    {m.notes ? (
                      <p className="whitespace-normal break-words text-[11px] text-muted">
                        <span className="text-faint">Notes: </span>
                        {m.notes}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="hidden sm:block">
              <Table>
                <TableHead>
                  <Th>Date</Th><Th>Medicine</Th><Th>Type</Th><Th>Quantity</Th><Th>By</Th><Th>Reference / notes</Th>
                </TableHead>
                <tbody>
                  {rows.map((m) => (
                    <TableRow key={m.id}>
                      <Td className="whitespace-nowrap text-muted">
                        {formatBusinessDateTime(m.date)}
                      </Td>
                      <Td>
                        <span className="font-medium text-foreground">{m.medicine_name ?? "Medicine"}</span>
                        <span className="block text-xs text-faint">{m.medicine_barcode}</span>
                      </Td>
                      <Td>
                        <Badge tone={toneFor(m.movement_type)}>
                          {m.movement_type.replace(/_/g, " ")}
                        </Badge>
                      </Td>
                      <Td className="font-semibold">{m.quantity}</Td>
                      <Td>{m.performed_by_name ?? "—"}</Td>
                      <Td className="text-muted">
                        {[m.reference, m.notes].filter(Boolean).join(" · ") || "—"}
                      </Td>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </div>
            <p className="border-t border-white/[0.06] px-3 py-2 text-xs text-faint sm:px-5 sm:py-3">
              {rows.length} of {count} movement(s) shown.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
