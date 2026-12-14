"use client";

// One pharmacy's management hub (admin enters the workspace).

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarcodeIcon,
  BoxIcon,
  ClipboardIcon,
  PillIcon,
  ReceiptIcon,
} from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { StoreGateway } from "@/components/store/store-gateway";
import type { Pharmacy } from "@/types/api";

interface SummaryRow {
  pharmacy: Pharmacy;
  medicines: number;
  units_in_stock: number;
  sales_today: number;
  revenue_today: number;
}

export default function AdminPharmacyWorkspacePage() {
  const params = useParams<{ id: string }>();
  const [row, setRow] = React.useState<SummaryRow | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<SummaryRow[]>("/api/admin/pharmacies/summary/", { bypassCache: true })
      .then((rows) => {
        if (cancelled) return;
        const found = (Array.isArray(rows) ? rows : []).find(
          (r) => r.pharmacy.id === params.id,
        );
        if (found) setRow(found);
        else setError("Pharmacy not found.");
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
  }, [params.id]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!row) {
    return (
      <Card className="border-danger/30">
        <CardContent className="py-10 text-center text-sm text-red-100">
          {error ?? "Pharmacy not found."}
        </CardContent>
      </Card>
    );
  }

  const p = row.pharmacy;
  const link = (path: string) =>
    `/admin${path}?pharmacy_id=${p.id}`;

  const destinations = [
    {
      title: "Medicines",
      body: `${row.medicines} active medicines in this pharmacy.`,
      href: link("/medicines"),
      icon: PillIcon,
    },
    {
      title: "Categories",
      body: "Branch categories plus shared platform ones.",
      href: "/admin/categories",
      icon: BoxIcon,
    },
    {
      title: "Stock movements",
      body: "The full movement ledger for this branch.",
      href: link("/stock/movements"),
      icon: ClipboardIcon,
    },
    {
      title: "Barcodes",
      body: "Print shelf and unit labels for this pharmacy.",
      href: link("/barcodes"),
      icon: BarcodeIcon,
    },
    {
      title: "Sales",
      body: `${row.sales_today} sale(s) today · ${formatMoney(row.revenue_today)}.`,
      href: link("/sales"),
      icon: ReceiptIcon,
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Pharmacy workspace"
        title={p.name}
        description={[p.location, p.phone].filter(Boolean).join(" · ") || "Manage this pharmacy."}
        actions={
          <Link href="/admin/management">
            <span className="inline-flex h-10 items-center rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-foreground hover:bg-white/[0.08]">
              All pharmacies
            </span>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone="primary">{row.medicines} medicines</Badge>
        <Badge>{row.units_in_stock} units in stock</Badge>
        <Badge tone={row.sales_today > 0 ? "success" : "neutral"}>
          {row.sales_today} sale(s) today · {formatMoney(row.revenue_today)}
        </Badge>
        {p.seats ? (
          <Badge>
            Managers {p.seats.managers}/{p.seats.manager_limit} · Dispensers{" "}
            {p.seats.dispensers}/{p.seats.dispenser_limit}
          </Badge>
        ) : null}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
        <div className="grid gap-3 sm:grid-cols-2">
          {destinations.map((d) => {
            const Icon = d.icon;
            return (
              <Link
                key={d.title}
                href={d.href}
                className="group rounded-2xl border border-white/[0.08] bg-card p-5 transition hover:border-primary/40"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Icon size={22} />
                </span>
                <h2 className="mt-3 font-display text-lg font-semibold text-foreground group-hover:text-primary">
                  {d.title}
                </h2>
                <p className="mt-1 text-sm text-muted">{d.body}</p>
              </Link>
            );
          })}
          <Link
            href={`/pharmacies/${p.id}`}
            className="group rounded-2xl border border-white/[0.08] bg-card p-5 transition hover:border-primary/40"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <ClipboardIcon size={22} />
            </span>
            <h2 className="mt-3 font-display text-lg font-semibold text-foreground group-hover:text-primary">
              Subscription &amp; details
            </h2>
            <p className="mt-1 text-sm text-muted">
              Access window, licence, photo, and deletion.
            </p>
          </Link>
        </div>

        <StoreGateway pharmacyId={p.id} />
      </div>
    </div>
  );
}
