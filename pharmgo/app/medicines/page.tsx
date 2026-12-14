"use client";

// Medicine catalogue (pharmacy-scoped). Staff manage their own pharmacy's
// medicines; admins can scope to any pharmacy.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useProducts } from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { apiGet } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ui/page-header";
import { SearchIcon, PlusIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { isAdminRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import type { Pharmacy } from "@/types/api";

export default function MedicinesPage() {
  const { user } = useAuth();
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [pharmacyId, setPharmacyId] = React.useState("");
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [rxOnly, setRxOnly] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const admin = isAdminRole(user?.role);

  React.useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  // Deep links from the admin management hub: ?pharmacy_id=<id>;
  // otherwise start from the shared admin pharmacy scope.
  React.useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("pharmacy_id");
    if (initial && /^\d+$/.test(initial)) setPharmacyId(initial);
    else if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const { data, loading, error, refresh } = useProducts({
    search: debounced || undefined,
    category: category || undefined,
    pharmacy_id: pharmacyId || undefined,
    requires_prescription: rxOnly || undefined,
    page_size: 100,
    includeInactive: true,
  });
  const { data: categories } = useCategories(pharmacyId || undefined);

  const stockBadge = (qty: number) =>
    qty === 0 ? (
      <Badge tone="danger">Out of stock</Badge>
    ) : qty <= 10 ? (
      <Badge tone="warning">Low · {qty}</Badge>
    ) : (
      <Badge tone="success">{qty}</Badge>
    );

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Medicines"
        description="Your pharmacy's catalogue with cost, price, stock, and barcodes."
        actions={
          <Link href={`${portalHref(user?.role, "/medicines")}/new`}>
            <Button>
              <PlusIcon size={16} /> Add medicine
            </Button>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <SearchIcon size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, brand, SKU, or barcode…"
            className="pl-10"
            aria-label="Search medicines"
          />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44" aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Select value={rxOnly} onChange={(e) => setRxOnly(e.target.value)} className="w-44" aria-label="Prescription filter">
          <option value="">All medicines</option>
          <option value="true">Prescription only</option>
          <option value="false">Over-the-counter</option>
        </Select>
        {admin ? (
          <Select value={pharmacyId} onChange={(e) => { setPharmacyId(e.target.value); setScopePharmacyId(e.target.value || "all"); }} className="w-52" aria-label="Pharmacy">
            <option value="">All pharmacies</option>
            {pharmacies.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
        ) : null}
      </div>

      {error ? (
        <Card className="mb-4 border-danger/30">
          <CardContent className="flex items-center justify-between py-3">
            <p className="text-sm text-red-100">{error}</p>
            <Button size="sm" variant="secondary" onClick={refresh}>Retry</Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonText key={i} className="h-10" />
            ))}
          </CardContent>
        ) : (data?.results?.length ?? 0) === 0 ? (
          <EmptyState
            title="No medicines yet"
            subtitle="Add your first medicine — stock-in will mint its unit barcode labels."
            action={
              <Link href={`${portalHref(user?.role, "/medicines")}/new`}>
                <Button>Add medicine</Button>
              </Link>
            }
          />
        ) : (
          <Table>
            <TableHead>
              <Th>Medicine</Th><Th>Barcode</Th><Th>Category</Th><Th>Price</Th><Th>Cost</Th><Th>Stock</Th><Th>Status</Th>
            </TableHead>
            <tbody>
              {data!.results.map((m) => (
                <TableRow key={m.id}>
                  <Td>
                    <Link
                      href={portalHref(user?.role, `/medicines/${m.id}`)}
                      className="font-semibold text-foreground hover:text-primary"
                    >
                      {m.name}
                    </Link>
                    <span className="block text-xs text-faint">
                      {[m.brand, m.sku, m.unit_of_measure].filter(Boolean).join(" · ")}
                      {m.requires_prescription ? " · Rx" : ""}
                    </span>
                  </Td>
                  <Td className="text-muted">{m.barcode}</Td>
                  <Td>{m.category_name ?? "—"}</Td>
                  <Td>{formatMoney(m.price)}</Td>
                  <Td className="text-muted">{formatMoney(m.cost_price)}</Td>
                  <Td>{stockBadge(m.stock)}</Td>
                  <Td>
                    <Badge tone={m.is_active ? "success" : "neutral"}>
                      {m.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
        {data && data.count > data.results.length ? (
          <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-faint">
            Showing {data.results.length} of {data.count} medicines — refine the search to narrow down.
          </p>
        ) : null}
      </Card>
    </div>
  );
}
