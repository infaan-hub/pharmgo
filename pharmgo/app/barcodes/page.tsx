"use client";

// Barcode viewer & label print studio: one card per medicine showing its
// primary Code-128 barcode plus unsold unit/pack labels.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BarcodeIcon, DownloadIcon, SearchIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { isAdminRole, normalizeRole, portalHref } from "@/lib/auth/roles";
import { usePharmacyScope } from "@/hooks/usePharmacyScope";
import { useToast } from "@/components/ui/toast";
import { downloadAuthorizedFile, saveBlob } from "@/lib/download";
import { cn } from "@/lib/utils";
import type { Pharmacy } from "@/types/api";

interface StudioMedicine {
  id: string;
  name: string;
  barcode: string;
  barcodeLabelSize: string;
  price: string;
  stock: number;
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

function BarcodeStrip({ code }: { code: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bwipjs = (await import("bwip-js")).default as unknown as {
          toCanvas: (
            canvas: HTMLCanvasElement,
            opts: Record<string, unknown>,
          ) => void;
        };
        if (!cancelled && canvasRef.current) {
          bwipjs.toCanvas(canvasRef.current, {
            bcid: "code128",
            text: code,
            scale: 2,
            height: 9,
            includetext: false,
          });
        }
      } catch {
        // strip falls back to the printed code text below
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  return <canvas ref={canvasRef} className="h-9 w-full object-contain sm:h-12" aria-label={`Barcode ${code}`} />;
}

export default function BarcodesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const admin = isAdminRole(user?.role);
  const canViewExpired = ["manager", "dispenser"].includes(
    normalizeRole(user?.role),
  );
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
      m.barcode.toLowerCase().includes(q)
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
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No barcodes found" subtitle="Medicines with stock will list their primary and unit labels here." />
      ) : (
        <div className="grid max-h-[720px] grid-cols-2 gap-2.5 overflow-auto pr-1 sm:gap-3">
          {filtered.map((m) => {
            const isSelected = selected.has(m.id);
            return (
              <div
                key={m.id}
                className={cn(
                  "group relative flex flex-col rounded-xl border border-border bg-gradient-to-br from-surface-subtle to-background p-2.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 sm:p-3",
                  isSelected && "border-primary/60",
                )}
              >
                <Link
                  href={portalHref(user?.role, `/barcodes/${m.id}`)}
                  aria-label={`Open ${m.name} label`}
                  className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60"
                />
                <label className="absolute right-2 top-2 z-20 cursor-pointer">
                  <span className="sr-only">Select {m.name} for printing</span>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(m.id)}
                    className="h-4 w-4 accent-[#4caf50]"
                  />
                </label>

                <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2 pr-6">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-foreground sm:text-sm">
                      {m.name}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-muted sm:text-[11px]">
                      {m.category?.name ?? "General"}
                    </p>
                  </div>
                  {m.stock <= 10 ? (
                    <Badge tone={m.stock === 0 ? "danger" : "warning"} className="shrink-0">
                      {m.stock} left
                    </Badge>
                  ) : null}
                </div>

                <p className="pointer-events-none relative z-10 mt-1.5 flex items-center gap-1.5 text-[10px] text-muted">
                  <BarcodeIcon size={14} className="shrink-0 text-primary" />
                  <span className="truncate">{formatMoney(m.price)} · {m.stock} in stock</span>
                </p>

                <div className="barcode-paper pointer-events-none relative z-10 mt-2 flex h-12 items-center justify-center rounded-lg border border-border/70 bg-white px-2 py-1.5 sm:mt-3 sm:h-16 sm:px-3 sm:py-2">
                  <BarcodeStrip code={m.barcode} />
                </div>
                <p className="pointer-events-none relative z-10 mt-1.5 truncate text-center font-mono text-[10px] font-semibold text-foreground sm:mt-2.5 sm:text-[11px]">
                  {m.barcode}
                </p>

                <div className="pointer-events-none relative z-10 mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-[10px] sm:mt-2.5 sm:pt-2.5 sm:text-[11px]">
                  <span
                    className="min-w-0 truncate text-muted"
                    title={`${m.barcodes.length} unsold label(s)`}
                  >
                    {m.barcodes.length} unsold
                  </span>
                  <button
                    type="button"
                    disabled={printingAll || printingId !== null}
                    className="pointer-events-auto inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline disabled:opacity-60"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      void printPdf([m.id], {
                        filename: `barcode-labels-${m.barcode}.pdf`,
                        cardId: m.id,
                      });
                    }}
                  >
                    <DownloadIcon size={13} />
                    {printingId === m.id ? "Preparing…" : "All barcodes"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted">
        Print on 30×20&nbsp;mm or 40×25&nbsp;mm thermal labels. Compact 12-digit unit
        codes stay scannable at the smallest card size, and every printed
        unit label matches one row in the barcode viewer — sold labels
        disappear there automatically after checkout.
      </p>
    </div>
  );
}
