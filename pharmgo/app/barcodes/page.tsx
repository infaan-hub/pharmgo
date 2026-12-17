"use client";

// Barcode viewer & label print studio: one thermal-label card per medicine
// showing its primary Code-128 barcode plus unsold unit/pack labels.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DownloadIcon, SearchIcon } from "@/components/ui/icons";
import {
  BarcodeSvg,
  PharmacyLogoBadge,
  formatLabelExpiry,
} from "@/components/barcode-label";
import { formatMoney } from "@/lib/format";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { useToast } from "@/components/ui/toast";
import { downloadAuthorizedFile, saveBlob } from "@/lib/download";
import { cn } from "@/lib/utils";
import type { Pharmacy } from "@/types/api";

interface StudioPharmacy {
  id: string;
  name: string;
  location: string;
  imageUrl: string | null;
}

interface StudioMedicine {
  id: string;
  name: string;
  barcode: string;
  barcodeLabelSize: string;
  price: string;
  stock: number;
  batchNo: string | null;
  expiryDate: string | null;
  pharmacy: StudioPharmacy | null;
  category: { id: string; name: string } | null;
  barcodes: Array<{
    id: string;
    barcode: string;
    unitId: string | null;
    quantityMultiplier: number;
    isPrimary: boolean;
    batchNo: string | null;
    expiryDate: string | null;
  }>;
}

export default function BarcodesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);
  const canViewExpired =
    admin || ["manager", "dispenser"].includes(normalizeRole(user?.role));
  const { pharmacyId: scopePharmacyId, setPharmacyId: setScopePharmacyId } =
    usePharmacyScope();
  const [medicines, setMedicines] = React.useState<StudioMedicine[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [pharmacyId, setPharmacyId] = React.useState("");
  const [printingAll, setPrintingAll] = React.useState(false);
  const [printingId, setPrintingId] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    if (scopePharmacyId !== "all") setPharmacyId(scopePharmacyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const suffix = pharmacyId ? `?pharmacy_id=${pharmacyId}` : "";
      const rows = await apiGet<StudioMedicine[]>(`/api/barcodes/${suffix}`, {
        bypassCache: true,
      });
      setMedicines(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [pharmacyId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!admin) return;
    apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true })
      .then((rows) => setPharmacies(Array.isArray(rows) ? rows : []))
      .catch(() => undefined);
  }, [admin]);

  const filtered = medicines.filter((m) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.barcode.toLowerCase().includes(q) ||
      (m.pharmacy?.name ?? "").toLowerCase().includes(q)
    );
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const printPdf = async (
    medicineIds?: string[],
    opts?: { filename?: string; cardId?: string },
  ) => {
    if (opts?.cardId) setPrintingId(opts.cardId);
    else setPrintingAll(true);
    try {
      const { blob, filename } = await downloadAuthorizedFile(
        "/api/barcodes/label/pdf/all/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pharmacy_id: pharmacyId || undefined,
            medicine_ids: medicineIds,
          }),
        },
      );
      saveBlob(blob, opts?.filename ?? filename ?? "barcode-labels-all.pdf");
      toast("Barcode labels PDF downloaded.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      if (opts?.cardId) setPrintingId(null);
      else setPrintingAll(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Barcodes"
        title="Label print studio"
        description="Code-128 shelf & sticker labels (30×20 / 40×25 mm) for primary codes and every unsold unit/pack label."
        actions={
          <>
            {canViewExpired ? (
              <Link href={portalHref(user?.role, "/barcodes/expired")}>
                <Button variant="secondary" size="sm">
                  Expired units
                </Button>
              </Link>
            ) : null}
            <Button
              loading={printingAll}
              disabled={printingId !== null}
              onClick={() =>
                void printPdf(selected.size ? Array.from(selected) : undefined, {
                  filename: selected.size
                    ? "barcode-labels-selected.pdf"
                    : "barcode-labels-all.pdf",
                })
              }
            >
              <DownloadIcon size={16} />
              {selected.size ? `Download selected (${selected.size})` : "All barcodes"}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <SearchIcon size={16} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicines or barcodes…"
            className="pl-10"
            aria-label="Search barcodes"
          />
        </div>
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

      {error ? (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-xs text-danger">
          <span>{error}</span>
          <button
            type="button"
            className="shrink-0 font-semibold underline underline-offset-2"
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-60 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No barcodes found" subtitle="Medicines with stock will list their primary and unit labels here." />
      ) : (
        <div className="grid max-h-[720px] grid-cols-2 gap-2.5 overflow-auto pr-1 sm:gap-3">
          {filtered.map((m) => {
            const isSelected = selected.has(m.id);
            const expiry = formatLabelExpiry(m.expiryDate);
            const lowStock = m.stock <= 10;
            const expiryText = expiry
              ? `EXP ${expiry}`
              : "No expiry date";
            const batchText = m.batchNo?.trim()
              ? ` · BATCH ${m.batchNo.trim()}`
              : "";
            return (
              <div
                key={m.id}
                className={cn(
                  "group relative flex flex-col rounded-2xl border bg-gradient-to-br from-[#DCE9F1] via-[#CBDDE8] to-[#B6CDDB] p-1.5 shadow-[0_6px_20px_-12px_rgba(0,0,0,0.65)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_-14px_rgba(0,0,0,0.75)] sm:p-2",
                  isSelected
                    ? "border-[#2B5563] ring-2 ring-[#2B5563]/25"
                    : "border-[#93AEBC] hover:border-[#2B5563]/60",
                )}
              >
                <Link
                  href={portalHref(user?.role, `/barcodes/${m.id}`)}
                  aria-label={`Open ${m.name} label`}
                  className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2B5563]/60"
                />
                <label className="absolute right-2 top-2 z-20 cursor-pointer p-1 sm:right-2.5 sm:top-2.5">
                  <span className="sr-only">Select {m.name} for printing</span>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(m.id)}
                    className="h-4 w-4 cursor-pointer accent-[#2B5563]"
                  />
                </label>

                {/* White paper label nested inside the glacier card frame. */}
                <div className="pointer-events-none relative z-10 flex flex-col rounded-xl bg-white p-2 text-[#15181C] sm:p-2.5">
                  {/* Pharmacy identity: circular logo badge + name/location. */}
                  <div className="pointer-events-none relative z-10 flex min-w-0 items-center gap-2 pr-6">
                    <PharmacyLogoBadge
                      imageUrl={m.pharmacy?.imageUrl}
                      alt={m.pharmacy?.name ?? "Pharmacy logo"}
                      className="h-8 w-8"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-bold leading-tight tracking-[-0.01em] text-[#15181C] sm:text-[13px]">
                        {m.pharmacy?.name ?? "Pharm Platform"}
                      </p>
                      <p className="mt-0.5 truncate text-[9px] font-medium leading-tight text-[#6B7280] sm:text-[10px]">
                        {m.pharmacy?.location?.trim() ||
                          m.category?.name ||
                          "Barcode label"}
                      </p>
                    </div>
                  </div>

                  {/* Product name + price, matching the reference label row. */}
                  <div className="pointer-events-none relative z-10 mt-1 flex items-baseline justify-between gap-2">
                    <p
                      className="min-w-0 flex-1 truncate text-[12.5px] font-bold leading-snug text-[#15181C] sm:text-[13.5px]"
                      title={m.name}
                    >
                      {m.name}
                    </p>
                    <p className="shrink-0 font-display text-[11.5px] font-bold leading-snug tabular-nums text-[#15181C] sm:text-[13px]">
                      {formatMoney(m.price)}
                    </p>
                  </div>

                  <div className="pointer-events-none relative z-10 mt-0.5 flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[9.5px] font-medium leading-tight text-[#7B828C] sm:text-[10px]">
                      {m.category?.name ?? "General"} · {m.stock} in stock
                    </p>
                    {lowStock ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full border px-1.5 py-px text-[8.5px] font-bold uppercase leading-tight tracking-wide sm:text-[9px]",
                          m.stock === 0
                            ? "border-[#F5C2C0] bg-[#FDECEC] text-[#B42318]"
                            : "border-[#F2D3A7] bg-[#FFF4E5] text-[#B54708]",
                        )}
                      >
                        {m.stock} left
                      </span>
                    ) : null}
                  </div>

                  {/* Large full-width Code-128 barcode + human-readable code. */}
                  <div className="pointer-events-none relative z-10 mt-2 h-14 w-full sm:mt-2.5 sm:h-16">
                    <BarcodeSvg code={m.barcode} />
                  </div>
                  <p
                    className="pointer-events-none relative z-10 mt-1 truncate text-center font-mono text-[10.5px] font-bold tracking-[0.06em] text-[#15181C] sm:text-[11.5px]"
                    title={m.barcode}
                  >
                    {m.barcode}
                  </p>
                  <p
                    className={cn(
                      "pointer-events-none relative z-10 mt-0.5 truncate text-center text-[8.5px] font-semibold uppercase tracking-[0.1em] sm:text-[9.5px]",
                      expiry ? "text-[#6B7280]" : "text-[#9AA1AA]",
                    )}
                    title={`${expiryText}${batchText}`}
                  >
                    {expiryText}
                    {batchText}
                  </p>

                  {/* Label footer: unsold count + per-medicine PDF download. */}
                  <div className="pointer-events-none relative z-10 mt-1.5 flex items-center justify-between gap-2 border-t border-dashed border-[#DFE3E6] pt-1.5 text-[9.5px] sm:text-[10.5px]">
                    <span
                      className="min-w-0 truncate font-medium text-[#6B7280]"
                      title={`${m.barcodes.length} unsold label(s)`}
                    >
                      {m.barcodes.length} unsold
                    </span>
                    <button
                      type="button"
                      disabled={printingAll || printingId !== null}
                      className="pointer-events-auto inline-flex shrink-0 items-center gap-1 font-bold text-[#0B7A55] transition-colors hover:text-[#065F46] hover:underline disabled:opacity-60"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void printPdf([m.id], {
                          filename: `barcode-labels-${m.barcode}.pdf`,
                          cardId: m.id,
                        });
                      }}
                    >
                      <DownloadIcon size={12} />
                      {printingId === m.id ? "Preparing…" : "All barcodes"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Print on 30×20&nbsp;mm or 40×25&nbsp;mm thermal labels. Each label carries
        the pharmacy logo and name, product and price, a full-width Code-128
        barcode, and the expiry date — the cards mirror the printed label, and
        sold labels disappear automatically after checkout.
      </p>
    </div>
  );
}
