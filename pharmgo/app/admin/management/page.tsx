"use client";

// Enter any pharmacy to manage its medicines, categories, and stock.

import * as React from "react";
import Link from "next/link";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { ArrowRightIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import type { Pharmacy } from "@/types/api";

interface SummaryRow {
  pharmacy: Pharmacy;
  medicines: number;
  units_in_stock: number;
  sales_today: number;
  revenue_today: number;
}

export default function AdminManagementPage() {
  const [rows, setRows] = React.useState<SummaryRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<SummaryRow[]>("/api/admin/pharmacies/summary/", { bypassCache: true })
      .then((d) => {
        if (!cancelled) setRows(Array.isArray(d) ? d : []);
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
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Manage pharmacies"
        description="Open a pharmacy workspace to manage its medicines, categories, stock, and sales."
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonText key={i} className="h-44" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No pharmacies yet"
            subtitle="Register a pharmacy first, then manage its workspace here."
            action={
              <Link href="/pharmacies">
                <span className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white">
                  Register pharmacy
                </span>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <Link
              key={row.pharmacy.id}
              href={`/admin/management/${row.pharmacy.id}`}
              className="group overflow-hidden rounded-3xl border border-white/[0.08] bg-card transition hover:border-primary/40"
            >
              <div className="relative h-36 bg-card-alt">
                {row.pharmacy.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.pharmacy.image_url} alt={row.pharmacy.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                ) : (
                  <div className="flex h-full items-center justify-center font-display text-4xl font-bold text-faint">
                    {row.pharmacy.name.charAt(0)}
                  </div>
                )}
                <span className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur group-hover:bg-primary">
                  <ArrowRightIcon size={17} />
                </span>
              </div>
              <div className="p-4">
                <h2 className="truncate font-display text-lg font-semibold text-foreground">
                  {row.pharmacy.name}
                </h2>
                <p className="mt-1 truncate text-sm text-muted">{row.pharmacy.location || "No location on file"}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge>{row.medicines} medicines</Badge>
                  <Badge tone="primary">{row.units_in_stock} units</Badge>
                  <Badge tone={row.sales_today > 0 ? "success" : "neutral"}>
                    {row.sales_today} sale(s) today · {formatMoney(row.revenue_today)}
                  </Badge>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
