"use client";

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import type { Category } from "@/types/api";

export function useCategories(pharmacyId?: string) {
  const [data, setData] = React.useState<Category[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const suffix = pharmacyId ? `?pharmacy_id=${pharmacyId}` : "";
    apiGet<Category[]>(`/api/categories/${suffix}`, { bypassCache: true })
      .then((d) => {
        if (!cancelled) {
          setData(Array.isArray(d) ? d : []);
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
  }, [pharmacyId, reloadKey]);

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);
  return { data, loading, error, refresh };
}
