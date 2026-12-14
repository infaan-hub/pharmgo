"use client";

import * as React from "react";
import { apiGet, errorMessage } from "@/lib/api";
import type { Paginated, PaymentDTO } from "@/types/api";

export function usePayments(params: { page?: number; status?: string; pharmacy_id?: string } = {}) {
  const [data, setData] = React.useState<Paginated<PaymentDTO> | null>(null);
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
    if (p.status) qs.set("status", p.status);
    if (p.pharmacy_id) qs.set("pharmacy_id", p.pharmacy_id);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    apiGet<Paginated<PaymentDTO>>(`/api/payments/${suffix}`, { bypassCache: true })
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
