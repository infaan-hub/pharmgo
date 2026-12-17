"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { apiGet, errorMessage } from "@/lib/api";
import { formatBusinessDate } from "@/lib/format";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import type { Paginated } from "@/types/api";

const PAGE_SIZE = 50;

interface ExpiredBarcode {
  id: string;
  barcode: string;
  unit_id: string | null;
  batch_no: string | null;
  expiry_date: string;
  created_at: string;
  medicine_id: string;
  medicine_name: string;
  medicine_barcode: string;
  pharmacy_id: string | null;
  pharmacy_name: string | null;
}

export default function ExpiredBarcodesPage() {
  const { user } = useAuth();
  const [labels, setLabels] = React.useState<ExpiredBarcode[]>([]);
  const [count, setCount] = React.useState(0);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedSearch]);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    try {
      const result = await apiGet<Paginated<ExpiredBarcode>>(
        `/api/barcodes/expired/?${params.toString()}`,
        { bypassCache: true },
      );
      setLabels(result.results ?? []);
      setCount(result.count ?? 0);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const showPharmacy = normalizeRole(user?.role) === "admin";

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-4">
      <PageHeader
        eyebrow="Barcodes"
        title="Expired barcode units"
        description="Unsold single-unit labels whose batch expiry date has passed. These labels are hidden from the available barcode list and cannot be sold."
        actions={
          <Link href={portalHref(user?.role, "/barcodes")}>
            <Button variant="secondary" size="sm">Label studio</Button>
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search medicine, batch, or barcode…"
          aria-label="Search expired barcode units"
          className="max-w-md"
        />
        <p className="text-xs text-muted" aria-live="polite">
          {count} expired unsold unit label{count === 1 ? "" : "s"}
        </p>
      </div>

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">
          <span>{error}</span>
          <button
            type="button"
            className="shrink-0 font-semibold underline"
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : labels.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No expired unit labels"
              subtitle="No unsold single-unit barcode labels have an expired batch date."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {labels.map((label) => (
            <Card key={label.id} className="min-w-0">
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={portalHref(user?.role, `/medicines/${label.medicine_id}`)}
                      className="truncate font-semibold text-foreground hover:text-primary"
                    >
                      {label.medicine_name}
                    </Link>
                    <Badge tone="danger">Expired</Badge>
                  </div>
                  <p className="mt-1 break-all font-mono text-sm font-semibold text-foreground">
                    {label.barcode}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    Batch {label.batch_no || "—"}
                    {label.unit_id ? ` · ${label.unit_id}` : ""}
                    {" · "}Medicine code {label.medicine_barcode}
                  </p>
                  {showPharmacy && label.pharmacy_name ? (
                    <p className="mt-1 text-xs text-faint">{label.pharmacy_name}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <p className="text-[10px] uppercase tracking-wide text-faint">
                    Expired
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-danger">
                    {formatBusinessDate(label.expiry_date)}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </Button>
          <span className="text-xs text-muted">
            Page {page} of {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pages || loading}
            onClick={() => setPage((current) => Math.min(pages, current + 1))}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
