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
import { formatBusinessDate, formatMoney } from "@/lib/format";
import { normalizeRole, portalHref } from "@/lib/auth/roles";
import type { Medicine, Paginated } from "@/types/api";

const PAGE_SIZE = 50;

export default function ExpiredMedicinesPage() {
  const { user } = useAuth();
  const [medicines, setMedicines] = React.useState<Medicine[]>([]);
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
      expired: "true",
      include_inactive: "true",
      ordering: "expiry_date",
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    if (debouncedSearch) params.set("search", debouncedSearch);
    try {
      const result = await apiGet<Paginated<Medicine>>(
        `/api/medicines/?${params.toString()}`,
        { bypassCache: true },
      );
      setMedicines(result.results ?? []);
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
    <div className="mx-auto w-full max-w-[1400px] space-y-4">
      <PageHeader
        eyebrow="Inventory"
        title="Expired medicines"
        description="Medicines with an expiry date that has passed, including inactive catalogue entries."
        actions={
          <Link href={portalHref(user?.role, "/medicines")}>
            <Button variant="secondary" size="sm">All medicines</Button>
          </Link>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search expired medicines…"
          aria-label="Search expired medicines"
          className="max-w-md"
        />
        <p className="text-xs text-muted" aria-live="polite">
          {count} expired medicine{count === 1 ? "" : "s"}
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
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-36 w-full" />
          ))}
        </div>
      ) : medicines.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No expired medicines"
              subtitle="There are no medicines with a past expiry date in this pharmacy."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {medicines.map((medicine) => (
            <Card key={medicine.id} className="min-w-0">
              <CardContent className="flex h-full flex-col gap-3">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {medicine.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {medicine.generic_name || medicine.brand || medicine.unit_of_measure}
                      {medicine.strength ? ` · ${medicine.strength}` : ""}
                    </p>
                  </div>
                  <Badge tone={medicine.is_active ? "danger" : "neutral"}>
                    {medicine.is_active ? "Expired" : "Inactive · expired"}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-faint">Expiry</p>
                    <p className="mt-0.5 font-semibold text-danger">
                      {formatBusinessDate(medicine.expiry_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-faint">Stock</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {medicine.stock}
                    </p>
                  </div>
                  <div>
                    <p className="text-faint">Batch</p>
                    <p className="mt-0.5 truncate text-foreground">
                      {medicine.batch_no || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-faint">Price</p>
                    <p className="mt-0.5 text-foreground">
                      {formatMoney(medicine.price)}
                    </p>
                  </div>
                </div>
                {showPharmacy && medicine.pharmacy_name ? (
                  <p className="truncate border-t border-white/[0.06] pt-2 text-xs text-muted">
                    {medicine.pharmacy_name}
                  </p>
                ) : null}
                <Link
                  href={portalHref(user?.role, `/medicines/${medicine.id}`)}
                  className="mt-auto text-xs font-semibold text-primary hover:underline"
                >
                  View medicine →
                </Link>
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
