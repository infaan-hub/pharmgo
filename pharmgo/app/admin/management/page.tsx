"use client";

// Admin pharmacy management (`/admin/management`).
//
// Lists every registered pharmacy; entering one opens its management
// area (`/admin/management/:id`) where the admin manages that pharmacy's
// medicines, categories, and stock.

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { ArrowRightIcon, BuildingIcon } from "@/components/ui/icons";
import { apiGet, errorMessage } from "@/lib/api";
import { formatCount, formatMoney } from "@/lib/format";
import type { Pharmacy } from "@/types/api";

interface SummaryRow {
  pharmacy: Pharmacy;
  medicines: number;
  units_in_stock: number;
  sales_today: number;
  revenue_today: number;
  movements_in: number;
  movements_out: number;
}

export default function AdminManagementPage() {
  const [rows, setRows] = React.useState<SummaryRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<SummaryRow[]>("/api/admin/pharmacies/summary/", {
        bypassCache: true,
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const visible = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      [row.pharmacy.name, row.pharmacy.location, row.pharmacy.phone]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [rows, search]);

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6">
      <PageHeader
        title="Pharmacy Management"
        description="Enter a pharmacy to manage its own medicines, categories, and stock."
      />

      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by name, location, or phone…"
        aria-label="Search pharmacies"
        className="max-w-md"
      />

      {loading && rows.length === 0 ? (
        <SkeletonText lines={5} />
      ) : error ? (
        <Card>
          <CardContent className="space-y-3 p-6 text-center">
            <p className="text-sm text-danger">{error}</p>
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          title="No pharmacies found"
          description="Register a pharmacy first, then enter it here to manage its medicines and categories."
          action={
            <Link href="/pharmacies">
              <Button>Go to pharmacy registry</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {visible.map((row) => {
            const pharmacy = row.pharmacy;
            return (
              <Card key={pharmacy.id} className="overflow-hidden">
                {pharmacy.image_url ? (
                  <div className="aspect-[2/1] w-full overflow-hidden bg-surface-subtle sm:aspect-[16/9]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pharmacy.image_url}
                      alt={pharmacy.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-[2/1] w-full items-center justify-center bg-surface-subtle text-muted sm:aspect-[16/9]">
                    <BuildingIcon size={40} />
                  </div>
                )}
                <CardContent className="space-y-1.5 p-2.5 sm:space-y-2 sm:p-4">
                  <div>
                    <p className="truncate font-display text-[13px] font-semibold leading-tight text-foreground sm:text-base">
                      {pharmacy.name}
                    </p>
                    <p className="truncate text-[10px] leading-tight text-muted sm:text-xs">
                      {[pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  <p className="truncate text-[10px] leading-snug text-muted sm:text-xs">
                    {formatCount(row.medicines)} medicines ·{" "}
                    {formatCount(row.sales_today)} sales today ·{" "}
                    {formatMoney(row.revenue_today)}
                  </p>
                  <p className="truncate text-[10px] leading-snug text-muted sm:text-xs">
                    Managers {pharmacy.seats?.managers ?? 0}/
                    {pharmacy.seats?.manager_limit ?? 2} · Dispensers{" "}
                    {pharmacy.seats?.dispensers ?? 0}/
                    {pharmacy.seats?.dispenser_limit ?? 3}
                  </p>

                  <Link href={`/admin/management/${pharmacy.id}`}>
                    <Button size="sm" className="w-full">
                      Enter pharmacy
                      <ArrowRightIcon className="ml-1.5 h-3.5 w-3.5" size={14} />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
