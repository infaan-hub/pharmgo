"use client";

import Link from "next/link";
import { ArrowLeftIcon, BuildingIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { Pharmacy } from "@/types/api";

export type ManagementSection = "overview" | "medicines" | "categories" | "stock";

/**
 * Shared header for the per-pharmacy management area: brand row plus
 * section tabs (Overview / Medicines / Categories / Stock movements).
 */
export function ManagementPharmacyHeader({
  pharmacy,
  section,
}: {
  pharmacy: Pharmacy;
  section: ManagementSection;
}) {
  const tabs: Array<{ key: ManagementSection; label: string; href: string }> = [
    {
      key: "overview",
      label: "Overview",
      href: `/admin/management/${pharmacy.id}`,
    },
    {
      key: "medicines",
      label: "Medicines",
      href: `/admin/medicines?pharmacy_id=${pharmacy.id}`,
    },
    {
      key: "categories",
      label: "Categories",
      href: "/admin/categories",
    },
    {
      key: "stock",
      label: "Stock movements",
      href: `/admin/stock/movements?pharmacy_id=${pharmacy.id}`,
    },
  ];

  return (
    <div className="space-y-4">
      <Link
        href="/admin/management"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon size={14} />
        All pharmacies
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        {pharmacy.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pharmacy.image_url}
            alt=""
            decoding="async"
            className="h-12 w-12 rounded-lg object-cover"
          />
        ) : (
          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-surface-subtle text-muted">
            <BuildingIcon size={24} />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
            {pharmacy.name}
          </h1>
          <p className="text-xs text-muted sm:text-sm">
            {[pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <nav
        aria-label="Pharmacy management sections"
        className="flex flex-wrap gap-1.5 border-b border-border pb-3"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={section === tab.key ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              section === tab.key
                ? "bg-primary text-canvas"
                : "bg-white/[0.06] text-muted hover:text-white",
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
