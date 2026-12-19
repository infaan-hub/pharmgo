"use client";

import * as React from "react";
import { apiGet } from "@/lib/api";
import { BuildingIcon } from "@/components/ui/icons";
import type { Pharmacy } from "@/types/api";

/** Assigned-pharmacy brand strip for store staff (dashboard/POS headers). */
export function PharmacyBrand() {
  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<Pharmacy>("/api/pharmacies/me/", { bypassCache: true })
      .then((d) => {
        if (!cancelled) setPharmacy(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!pharmacy) return null;

  return (
    <div className="flex items-center gap-2.5">
      {pharmacy.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={pharmacy.image_url}
          alt=""
          decoding="async"
          className="h-8 w-8 shrink-0 rounded-lg object-cover"
        />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-muted">
          <BuildingIcon size={16} />
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-white">{pharmacy.name}</p>
        <p className="truncate text-[11px] text-muted">
          {[pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}
