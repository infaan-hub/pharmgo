"use client";

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import type { Medicine, Paginated } from "@/types/api";

export interface ProductsParams {
  page?: number;
  page_size?: number;
  search?: string;
  category?: string;
  pharmacy_id?: string;
  requires_prescription?: string;
  ordering?: string;
  includeInactive?: boolean;
}

export function useProducts(params: ProductsParams = {}) {
  const [data, setData] = React.useState<Paginated<Medicine> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  const key = JSON.stringify(params);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const p = JSON.parse(key) as ProductsParams;
    const qs = new URLSearchParams();
    if (p.page) qs.set("page", String(p.page));
    if (p.page_size) qs.set("page_size", String(p.page_size));
    if (p.search) qs.set("search", p.search);
    if (p.category) qs.set("category", p.category);
    if (p.pharmacy_id) qs.set("pharmacy_id", p.pharmacy_id);
    if (p.requires_prescription) qs.set("requires_prescription", p.requires_prescription);
    if (p.ordering) qs.set("ordering", p.ordering);
    if (p.includeInactive) qs.set("include_inactive", "true");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    apiGet<Paginated<Medicine>>(`/api/medicines/${suffix}`, { bypassCache: true })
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

export async function fetchMedicine(id: string): Promise<Medicine> {
  return apiGet<Medicine>(`/api/medicines/${id}/`, { bypassCache: true });
}
