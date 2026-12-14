"use client";

import * as React from "react";
import { Select } from "@/components/ui/select";
import { useAuth } from "@/components/auth/auth-provider";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { isAdminRole } from "@/lib/auth/roles";
import { apiGet } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { Pharmacy } from "@/types/api";

/**
 * Admin-only pharmacy scope selector. Renders nothing for other roles;
 * the selection is shared across admin pages via `usePharmacyScope`.
 */
export function PharmacyScopeSelect({
  className,
}: {
  className?: string;
}) {
  const { user } = useAuth();
  const { pharmacyId, setPharmacyId } = usePharmacyScope();
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);

  const isAdmin = isAdminRole(user?.role);

  React.useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => {
        if (!cancelled) setPharmacies(Array.isArray(rows) ? rows : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  if (!isAdmin) return null;

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <label
        htmlFor="pharmacy-scope"
        className="shrink-0 text-xs font-medium text-muted"
      >
        Pharmacy
      </label>
      <Select
        id="pharmacy-scope"
        value={pharmacyId}
        onChange={(event) => setPharmacyId(event.target.value)}
        className="h-9 w-56"
        aria-label="Filter by pharmacy"
      >
        <option value="all">All pharmacies</option>
        {pharmacies.map((pharmacy) => (
          <option key={pharmacy.id} value={pharmacy.id}>
            {pharmacy.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
