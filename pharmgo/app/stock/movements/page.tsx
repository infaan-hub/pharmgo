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
import { cn } from "@/lib/utils";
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

// Compact the ledger cells on phones while keeping the desktop density.
const headCell = "max-sm:h-9 max-sm:px-2.5";
const bodyCell = "max-sm:px-2.5 max-sm:py-2";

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
    <div className="mx-auto w-full max-w-[1400px] space-y-4 sm:space-y-6">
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
            <Table className="max-sm:text-xs">
              <TableHead>
                <Th className={headCell}>Date</Th>
                <Th className={headCell}>Medicine</Th>
                <Th className={headCell}>Type</Th>
                <Th className={headCell}>Quantity</Th>
                <Th className={headCell}>By</Th>
                <Th className={headCell}>Reference / notes</Th>
              </TableHead>
              <tbody>
                {rows.map((m) => (
                  <TableRow key={m.id}>
                    <Td className={cn(bodyCell, "whitespace-nowrap text-muted")}>
                      {formatBusinessDateTime(m.date)}
                    </Td>
                    <Td className={bodyCell}>
                      <span className="font-medium text-foreground">{m.medicine_name ?? "Medicine"}</span>
                      <span className="block text-xs text-faint">{m.medicine_barcode}</span>
                    </Td>
                    <Td className={bodyCell}>
                      <Badge tone={toneFor(m.movement_type)}>
                        {m.movement_type.replace(/_/g, " ")}
                      </Badge>
                    </Td>
                    <Td className={cn(bodyCell, "font-semibold")}>{m.quantity}</Td>
                    <Td className={bodyCell}>{m.performed_by_name ?? "—"}</Td>
                    <Td className={cn(bodyCell, "text-muted")}>
                      {[m.reference, m.notes].filter(Boolean).join(" · ") || "—"}
                    </Td>
                  </TableRow>
                ))}
              </tbody>
            </Table>
            <p className="border-t border-white/[0.06] px-3 py-2 text-xs text-faint sm:px-5 sm:py-3">
              {rows.length} of {count} movement(s) shown.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
