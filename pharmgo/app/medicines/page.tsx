"use client";

// Medicine catalogue: live search, category/pharmacy/Rx filtering, and
// floating-medallion product cards (pharmacy-scoped).

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { useProducts } from "@/hooks/useProducts";
import { useCategories } from "@/hooks/useCategories";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { apiGet, apiUpload, errorMessageWithStatus } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/ui/page-header";
import { PillIcon, PlusIcon, SearchIcon } from "@/components/ui/icons";
import { MedicineImage } from "@/components/medicine-image";
import { useToast } from "@/components/ui/toast";
import { formatCount, formatMoney } from "@/lib/format";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import {
  appendImageFile,
  IMAGE_ACCEPT,
  validateImageFile,
} from "@/lib/image-upload";
import type { Medicine, Pharmacy } from "@/types/api";

const PAGE_SIZE = 24;

function MedicineCard({
  medicine,
  detailHref,
  canManage,
  onUploadImage,
  uploading,
}: {
  medicine: Medicine;
  detailHref: string;
  canManage: boolean;
  onUploadImage: (file: File) => void;
  uploading: boolean;
}) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const isOut = medicine.stock <= 0;
  const isLow = medicine.stock <= 10;

  return (
    <div className="group relative flex flex-col rounded-[22px] border border-white/[0.07] bg-[#2a2a2e] px-3 pt-3 pb-3 text-center shadow-[0_18px_38px_-12px_rgba(0,0,0,0.65)] transition-all duration-200 hover:-translate-y-1 hover:border-white/15 sm:rounded-[28px] sm:px-5 sm:pt-20 sm:pb-4">
      <Link
        href={detailHref}
        className="relative mx-auto mb-2.5 flex h-20 w-20 items-center justify-center sm:absolute sm:-top-11 sm:left-1/2 sm:mb-0 sm:h-28 sm:w-28 sm:-translate-x-1/2"
      >
        <MedicineImage
          src={medicine.image_url}
          alt={medicine.name}
          className="h-16 w-16 rounded-2xl object-contain drop-shadow-[0_14px_18px_rgba(0,0,0,0.68)] transition-transform duration-300 group-hover:scale-110 sm:h-24 sm:w-24"
          fallback={
            <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-[#38383f] via-[#2e2e34] to-[#222226] text-white shadow-[0_14px_24px_rgba(0,0,0,0.6)] transition-transform duration-300 group-hover:scale-105 sm:h-24 sm:w-24">
              <span className="text-[#D2E2EC]">
                <PillIcon size={24} />
              </span>
              <span className="mt-0.5 text-[9px] font-semibold text-[#d4d4d8]">
                {medicine.name.slice(0, 2).toUpperCase()}
              </span>
            </div>
          }
        />
      </Link>

      <div className="relative mb-2.5 flex items-center justify-between gap-1 sm:absolute sm:top-3 sm:right-3 sm:left-3 sm:mb-0">
        <span className="max-w-[110px] truncate rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] font-medium text-[#d4d4d8] sm:px-2.5 sm:text-[10px]">
          {medicine.category_name ?? "General"}
        </span>
        {canManage ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={IMAGE_ACCEPT}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) onUploadImage(f);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-full bg-[#38383f] px-2 py-0.5 text-[9px] font-semibold text-white transition-colors hover:bg-[#D2E2EC] hover:text-canvas disabled:opacity-60 sm:px-2.5 sm:text-[10px]"
            >
              {uploading ? "…" : medicine.image_url ? "Photo" : "+ Photo"}
            </button>
          </>
        ) : null}
      </div>

      <Link href={detailHref} className="block">
        <h3 className="line-clamp-1 font-display text-sm font-bold text-white transition-colors group-hover:text-[#D2E2EC] sm:text-base">
          {medicine.name}
        </h3>
      </Link>

      <p className="mt-1 text-[11px] font-medium text-[#71717a]">
        {medicine.generic_name ?? medicine.brand ?? medicine.unit_of_measure}
        {medicine.requires_prescription ? " · Rx" : ""}
      </p>

      <p className="mt-0.5 font-display text-base font-extrabold text-white tabular-nums sm:text-lg">
        {formatMoney(medicine.price)}
      </p>

      <div className="mt-2.5 space-y-1.5 text-left">
        {medicine.barcode ? (
          <div className="flex items-center justify-between gap-2 rounded-full bg-[#1c1c1e] px-2 py-1 sm:px-3">
            <span className="truncate font-mono text-[9px] text-[#a1a1aa] sm:text-[10px]">
              {medicine.barcode}
            </span>
            <a
              href={`/api/barcodes/label/?barcode=${encodeURIComponent(medicine.barcode)}&name=${encodeURIComponent(medicine.name)}&price=${encodeURIComponent(medicine.price)}`}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 text-[9px] font-semibold text-[#D2E2EC] hover:underline sm:text-[10px]"
              title="Print Code 128 label"
            >
              Label
            </a>
          </div>
        ) : null}
      </div>

      <div className="mt-auto flex items-end justify-between gap-1 border-t border-white/[0.06] pt-3 text-xs">
        <div className="flex flex-col items-start gap-0.5">
          {medicine.requires_prescription ? (
            <Badge tone="warning">Rx</Badge>
          ) : (
            <span className="text-[10px] font-semibold text-[#D2E2EC]">OTC</span>
          )}
          <Link
            href={detailHref}
            className="text-[10px] font-semibold text-[#D2E2EC] hover:underline sm:text-[11px]"
          >
            Manage →
          </Link>
        </div>

        <div className="text-right leading-tight">
          <span
            className={cn(
              "block font-mono text-[11px] font-bold tabular-nums sm:text-xs",
              isOut || isLow ? "text-[#e53935]" : "text-[#a1a1aa]",
            )}
          >
            {medicine.stock}
          </span>
          <span className="text-[10px] font-bold text-white sm:text-[11px]">Total Stock</span>
        </div>
      </div>
    </div>
  );
}

export default function MedicinesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [pharmacyId, setPharmacyId] = React.useState("");
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [rxOnly, setRxOnly] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [page, setPage] = React.useState(1);
  const [uploadingId, setUploadingId] = React.useState<string | null>(null);
  const admin = isAdminRole(user?.role);
  const canViewExpired =
    admin || ["manager", "dispenser"].includes(normalizeRole(user?.role));
  const canManage = ["admin", "manager", "dispenser"].includes(
    (user?.role ?? "").toLowerCase(),
  );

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
    setPage(1);
  }, [debounced, category, pharmacyId, rxOnly]);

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
    page,
    page_size: PAGE_SIZE,
    includeInactive: true,
  });
  const { data: categories } = useCategories(pharmacyId || undefined);

  const uploadImage = async (medicineId: string, file: File) => {
    const problem = validateImageFile(file);
    if (problem) {
      toast(problem, "error");
      return;
    }
    setUploadingId(medicineId);
    try {
      const fd = new FormData();
      await appendImageFile(fd, file);
      await apiUpload(`/api/medicines/${medicineId}/image/`, fd);
      refresh();
      toast("Medicine photo uploaded.");
    } catch (err) {
      toast(errorMessageWithStatus(err), "error");
    } finally {
      setUploadingId(null);
    }
  };

  const total = data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Medicines"
        description="Your pharmacy's catalogue with cost, price, stock, and barcodes."
        actions={
          <>
            {canViewExpired ? (
              <Link href={portalHref(user?.role, "/medicines/expired")}>
                <Button variant="secondary" size="sm">
                  Expired medicines
                </Button>
              </Link>
            ) : null}
            <Link href={`${portalHref(user?.role, "/medicines")}/new`}>
              <Button size="sm">
                <PlusIcon size={16} /> Add medicine
              </Button>
            </Link>
          </>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex flex-1 items-center">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, generic, brand, or barcode…"
            className="h-11 w-full rounded-full border-white/10 bg-[#141416] pr-12 pl-5 text-sm text-white placeholder:text-[#71717a]"
            aria-label="Search medicines"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#48484f] text-white"
          >
            <SearchIcon size={16} />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            <Select
              value={pharmacyId}
              onChange={(e) => {
                setPharmacyId(e.target.value);
                setScopePharmacyId(e.target.value || "all");
              }}
              className="w-52"
              aria-label="Pharmacy"
            >
              <option value="">All pharmacies</option>
              {pharmacies.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}{" "}
          <button type="button" className="font-semibold underline" onClick={refresh}>
            Retry
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-12 pt-10 sm:gap-x-5 sm:gap-y-14 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-72 w-full" />
          ))}
        </div>
      ) : (data?.results?.length ?? 0) === 0 ? (
        <EmptyState
          title="No medicines yet"
          subtitle="Add your first medicine — stock-in will mint its unit barcode labels."
          action={
            <Link href={`${portalHref(user?.role, "/medicines")}/new`}>
              <Button size="sm">Add medicine</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-12 pt-10 sm:gap-x-5 sm:gap-y-14 lg:grid-cols-3 xl:grid-cols-4">
            {data!.results.map((m) => (
              <MedicineCard
                key={m.id}
                medicine={m}
                detailHref={portalHref(user?.role, `/medicines/${m.id}`)}
                canManage={canManage}
                uploading={uploadingId === m.id}
                onUploadImage={(file) => void uploadImage(m.id, file)}
              />
            ))}
          </div>

          {pages > 1 ? (
            <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted">
                Page {page} of {pages} · {formatCount(total)} medicines
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= pages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
