"use client";

// Admin per-pharmacy management hub (`/admin/management/:id`).

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { StoreGateway } from "@/components/store/store-gateway";
import {
  ArrowRightIcon,
  BarcodeIcon,
  ClipboardIcon,
  PillIcon,
  ReceiptIcon,
  BuildingIcon,
} from "@/components/ui/icons";
import { ManagementPharmacyHeader } from "@/components/admin/management-header";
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

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-[#242429] p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        {label}
      </p>
      <p className="mt-1.5 font-display text-xl font-bold leading-none tabular-nums text-white">
        {value}
      </p>
    </div>
  );
}

function SectionCard({
  title,
  description,
  href,
  actionLabel,
  icon,
}: {
  title: string;
  description: string;
  href: string;
  actionLabel: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex flex-col space-y-1 p-5">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-subtle text-muted">
            {icon}
          </span>
          {title}
        </h3>
      </div>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted">{description}</p>
        <Link href={href}>
          <Button size="sm" variant="secondary">
            {actionLabel}
            <ArrowRightIcon className="ml-1.5 h-3.5 w-3.5" size={14} />
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

export default function AdminManagementPharmacyPage() {
  const params = useParams<{ id: string }>();
  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);
  const [row, setRow] = React.useState<SummaryRow | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [detail, summary] = await Promise.all([
          apiGet<Pharmacy>(`/api/admin/pharmacies/${params.id}/`, {
            bypassCache: true,
          }),
          apiGet<SummaryRow[]>("/api/admin/pharmacies/summary/", {
            bypassCache: true,
          }).catch(() => null),
        ]);
        if (cancelled) return;
        setPharmacy(detail);
        setRow(
          (Array.isArray(summary) ? summary : []).find(
            (entry) => entry.pharmacy.id === params.id,
          ) ?? null,
        );
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-6">
        <SkeletonText lines={6} />
      </div>
    );
  }

  if (error || !pharmacy) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-6">
        <PageHeader
          title="Pharmacy management"
          description="This pharmacy could not be loaded."
        />
        <EmptyState
          title="Pharmacy not found"
          description={error ?? "This pharmacy does not exist."}
          action={
            <Link href="/admin/management">
              <Button>Back to all pharmacies</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6">
      <ManagementPharmacyHeader pharmacy={pharmacy} section="overview" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Medicines" value={formatCount(row?.medicines ?? 0)} />
        <StatTile label="Sales today" value={formatCount(row?.sales_today ?? 0)} />
        <StatTile label="Revenue today" value={formatMoney(row?.revenue_today ?? 0)} />
        <StatTile
          label="Movements in / out"
          value={`${formatCount(row?.movements_in ?? 0)} / ${formatCount(row?.movements_out ?? 0)}`}
        />
        <StatTile
          label="Staff seats"
          value={`${pharmacy.seats?.managers ?? 0}/${pharmacy.seats?.manager_limit ?? 2} mgr · ${pharmacy.seats?.dispensers ?? 0}/${pharmacy.seats?.dispenser_limit ?? 3} disp`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SectionCard
          title="Medicines"
          description="Add medicines with opening stock, view this pharmacy's catalogue, and add stock to existing medicines."
          href={`/admin/medicines?pharmacy_id=${pharmacy.id}`}
          actionLabel="Manage medicines"
          icon={<PillIcon size={16} />}
        />
        <SectionCard
          title="Categories"
          description="Create and manage the categories used by this pharmacy's medicines."
          href="/admin/categories"
          actionLabel="Manage categories"
          icon={<ClipboardIcon size={16} />}
        />
        <SectionCard
          title="Staff roster"
          description="Assign this pharmacy's managers (max 2) and dispensers (max 3)."
          href={`/pharmacies/${pharmacy.id}`}
          actionLabel="Manage staff"
          icon={<BuildingIcon size={16} />}
        />
        <SectionCard
          title="Stock movements"
          description="Full stock movement ledger for this pharmacy only."
          href={`/admin/stock/movements?pharmacy_id=${pharmacy.id}`}
          actionLabel="View movements"
          icon={<BarcodeIcon size={16} />}
        />
      </div>

      <StoreGateway pharmacyId={pharmacy.id} />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="neutral">
          {pharmacy.seats?.managers ?? 0}/{pharmacy.seats?.manager_limit ?? 2} managers
        </Badge>
        <Badge tone="neutral">
          {pharmacy.seats?.dispensers ?? 0}/{pharmacy.seats?.dispenser_limit ?? 3} dispensers
        </Badge>
        <Link
          href="/admin/sales"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
        >
          <ReceiptIcon size={14} />
          Sales across all pharmacies
        </Link>
      </div>
    </div>
  );
}
