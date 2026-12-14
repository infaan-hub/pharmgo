"use client";

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import type { DashboardOverview } from "@/types/api";

export type DashboardRange = "today" | "week" | "month" | "year";

export function useDashboard(range: DashboardRange, pharmacyId?: string) {
  const [data, setData] = React.useState<DashboardOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    setRefreshing((prev) => prev || Boolean(data));
    if (!data) setLoading(true);
    const qs = new URLSearchParams({ range });
    if (pharmacyId) qs.set("pharmacy_id", pharmacyId);
    apiGet<DashboardOverview>(`/api/dashboard/overview/?${qs.toString()}`, {
      bypassCache: true,
    })
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setLastUpdated(new Date());
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, pharmacyId, reloadKey]);

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);
  return { data, loading, refreshing, lastUpdated, error, refresh };
}
