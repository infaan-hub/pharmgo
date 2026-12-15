"use client";

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import type { Paginated, SaleDTO } from "@/types/api";

export function useSales(params: { page?: number; pharmacy_id?: string; status?: string; search?: string } = {}) {
  const [data, setData] = React.useState<Paginated<SaleDTO> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  const key = JSON.stringify(params);
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const p = JSON.parse(key) as typeof params;
    const qs = new URLSearchParams();
    if (p.page) qs.set("page", String(p.page));
    if (p.pharmacy_id) qs.set("pharmacy_id", p.pharmacy_id);
    if (p.status) qs.set("status", p.status);
    if (p.search) qs.set("search", p.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    apiGet<Paginated<SaleDTO>>(`/api/sales/${suffix}`, { bypassCache: true })
      .then((d) => {
        if (!cancelled) {
          setData(d);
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
  }, [key, reloadKey]);

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);
  return { data, loading, error, refresh };
}

export async function fetchSale(id: string): Promise<SaleDTO> {
  return apiGet<SaleDTO>(`/api/sales/${id}/`, { bypassCache: true });
}
