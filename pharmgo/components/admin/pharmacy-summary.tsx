"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SkeletonText } from "@/components/ui/skeleton";
import { BuildingIcon } from "@/components/ui/icons";
import { useAuth } from "@/components/auth/auth-provider";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { isAdminRole } from "@/lib/auth/roles";
import { apiGet } from "@/lib/api";
import { formatCount, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Pharmacy } from "@/types/api";

interface SummaryRowApi {
  pharmacy: Pharmacy;
  medicines: number;
  units_in_stock: number;
  sales_today: number;
  revenue_today: number;
  movements_in: number;
  movements_out: number;
}

/**
 * All-pharmacies summary for admin pages: one row per registered pharmacy
 * with staff seats, medicines, today's sales, and stock movement totals.
 * The row matching the current scope selection (if any) is highlighted.
 */
export function PharmacySummary() {
  const { user } = useAuth();
  const { pharmacyId: scopePharmacyId } = usePharmacyScope();
  const [rows, setRows] = React.useState<SummaryRowApi[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const isAdmin = isAdminRole(user?.role);

  React.useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    apiGet<SummaryRowApi[]>("/api/admin/pharmacies/summary/", {
      bypassCache: true,
    })
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setError("Unable to load pharmacy summary.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (!isAdmin) return null;

  const totals = rows
    ? {
        pharmacies: rows.length,
        managers: rows.reduce((s, r) => s + (r.pharmacy.seats?.managers ?? 0), 0),
        dispensers: rows.reduce((s, r) => s + (r.pharmacy.seats?.dispensers ?? 0), 0),
        medicines: rows.reduce((s, r) => s + r.medicines, 0),
        sales: rows.reduce((s, r) => s + r.sales_today, 0),
        revenue: rows.reduce((s, r) => s + r.revenue_today, 0),
      }
    : null;

  return (
    <Card>
      <CardHeader
        title="Pharmacies summary"
        subtitle={
          totals
            ? `${totals.pharmacies} pharmacies · ${totals.managers} managers · ${totals.dispensers} dispensers · ${totals.medicines} medicines · ${formatCount(totals.sales)} sales today · ${formatMoney(totals.revenue)} today`
            : undefined
        }
      />
      <CardContent>
        {loading ? (
          <SkeletonText lines={3} />
        ) : error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : !rows || rows.length === 0 ? (
          <p className="text-sm text-muted">
            No pharmacies registered yet. Register one from{" "}
            <Link href="/pharmacies" className="font-medium text-primary hover:underline">
              Pharmacies
            </Link>
            .
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-border/70 text-muted">
                  <th className="py-2 pr-3 font-medium">Pharmacy</th>
                  <th className="px-3 py-2 font-medium">Staff</th>
                  <th className="px-3 py-2 text-right font-medium">Medicines</th>
                  <th className="px-3 py-2 text-right font-medium">Sales today</th>
                  <th className="py-2 pl-3 text-right font-medium">Stock IN / OUT</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const highlighted = row.pharmacy.id === scopePharmacyId;
                  return (
                    <tr
                      key={row.pharmacy.id}
                      className={cn(
                        "border-b border-border/50 last:border-0",
                        highlighted && "bg-primary/10",
                      )}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          {row.pharmacy.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={row.pharmacy.image_url}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="h-8 w-8 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-muted">
                              <BuildingIcon size={16} />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {row.pharmacy.name}
                            </p>
                            <p className="truncate text-[11px] text-muted">
                              {row.pharmacy.location}
                              {row.pharmacy.location && row.pharmacy.phone ? " · " : ""}
                              {row.pharmacy.phone}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-muted">
                        {row.pharmacy.seats?.managers ?? 0}/
                        {row.pharmacy.seats?.manager_limit ?? 2} managers ·{" "}
                        {row.pharmacy.seats?.dispensers ?? 0}/
                        {row.pharmacy.seats?.dispenser_limit ?? 3} dispensers
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                        {formatCount(row.medicines)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-foreground">
                        {formatCount(row.sales_today)} · {formatMoney(row.revenue_today)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pl-3 text-right tabular-nums text-muted">
                        +{formatCount(row.movements_in)} / −{formatCount(row.movements_out)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
