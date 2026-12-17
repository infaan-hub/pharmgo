"use client";

// Medicine barcode inventory: every available unit label of one medicine
// (pack labels and already-scanned codes are excluded), with per-label
// PDF download and copy.

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiGet, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { MARKET_POS_SCANS_KEY } from "@/hooks/useMarketPosCart";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { BarcodeIcon, CheckIcon, CopyIcon, DownloadIcon } from "@/components/ui/icons";
import { PharmacyLogoBadge } from "@/components/barcode-label";
import { formatMoney } from "@/lib/format";
import { downloadAuthorizedFile, saveBlob } from "@/lib/download";
import { useToast } from "@/components/ui/toast";

interface StudioBarcode {
  id: string;
  barcode: string;
  unitId: string | null;
  quantityMultiplier: number;
  isPrimary: boolean;
  batchNo: string | null;
  expiryDate: string | null;
}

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
  barcodeLabelSize?: string;
  price: string;
  stock: number;
  batchNo?: string | null;
  expiryDate?: string | null;
  category: { id: string; name: string } | null;
  pharmacy?: StudioPharmacy | null;
  barcodes: StudioBarcode[];
}

interface CartUnitSelection {
  barcode: string;
  medicineId: string;
  quantityMultiplier: number;
  batchNo: string | null;
  pending: boolean;
}

/** Unit labels already scanned or selected from the quantity screen. */
function readCartUnitSelections(): CartUnitSelection[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MARKET_POS_SCANS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const value = row as Partial<CartUnitSelection>;
      if (typeof value.barcode !== "string") return [];
      return [{
        barcode: value.barcode,
        medicineId: typeof value.medicineId === "string" ? value.medicineId : "",
        quantityMultiplier: Number.isInteger(value.quantityMultiplier) && Number(value.quantityMultiplier) > 0 ? Number(value.quantityMultiplier) : 1,
        batchNo: typeof value.batchNo === "string" ? value.batchNo : null,
        pending: value.pending === true,
      }];
    });
  } catch {
    return [];
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // fall through to the execCommand fallback
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function MedicineBarcodesPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [medicine, setMedicine] = React.useState<StudioMedicine | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [cartSelections, setCartSelections] = React.useState<CartUnitSelection[]>([]);
  const [cartVersion, setCartVersion] = React.useState(0);

  React.useEffect(() => {
    const syncCart = () => {
      const nextSelections = readCartUnitSelections();
      setCartSelections(nextSelections);
      // Checkout clears the active cart after the server has stamped the
      // sold labels. Reload the server list then so sold codes do not return.
      if (nextSelections.length === 0) {
        setCartVersion((version) => version + 1);
      }
    };
    syncCart();
    window.addEventListener("storage", syncCart);
    window.addEventListener("sz-cart-change", syncCart);
    window.addEventListener("focus", syncCart);
    return () => {
      window.removeEventListener("storage", syncCart);
      window.removeEventListener("sz-cart-change", syncCart);
      window.removeEventListener("focus", syncCart);
    };
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<StudioMedicine[]>("/api/barcodes/", { bypassCache: true })
      .then((rows) => {
        if (cancelled) return;
        const byLabel = rows.find((med) =>
          med.barcodes.some((b) => b.id === params.id),
        );
        const direct = rows.find(
          (med) => med.id === params.id || med.barcode === params.id,
        );
        const found = byLabel ?? direct;
        if (found) setMedicine(found);
        else setError("Medicine not found in the barcode studio.");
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
  }, [params.id, cartVersion]);

  const downloadPdf = async (label: StudioBarcode) => {
    if (!medicine) return;
    setDownloadingId(label.id);
    try {
      const qs = new URLSearchParams({
        barcode: label.barcode,
        name: medicine.name,
        price: medicine.price,
      });
      if (medicine.barcodeLabelSize) qs.set("size", medicine.barcodeLabelSize);
      if (medicine.pharmacy?.id) qs.set("pharmacy_id", medicine.pharmacy.id);
      const batchNo = label.batchNo ?? medicine.batchNo;
      if (batchNo) qs.set("batch_no", batchNo);
      const expiryDate = label.expiryDate ?? medicine.expiryDate;
      if (expiryDate) qs.set("expiry_date", expiryDate.slice(0, 10));
      const { blob, filename } = await downloadAuthorizedFile(
        `/api/barcodes/label/?${qs.toString()}`,
      );
      saveBlob(blob, filename ?? `label-${label.barcode}.pdf`);
      toast("Label PDF downloaded.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDownloadingId(null);
    }
  };

  const copyBarcode = async (label: StudioBarcode) => {
    const ok = await copyText(label.barcode);
    if (ok) {
      setCopiedId(label.id);
      toast("Barcode copied.");
      window.setTimeout(() => setCopiedId(null), 2000);
    } else {
      toast("Copy failed — select the barcode manually.", "error");
    }
  };

  const unitLabels = medicine
    ? medicine.barcodes.filter(
        (b) =>
          !b.isPrimary &&
          b.quantityMultiplier === 1 &&
          Boolean(b.batchNo) &&
          Boolean(b.expiryDate) &&
          new Date(b.expiryDate!).getTime() > Date.now(),
      ).slice(0, Math.max(0, medicine.stock))
    : [];
  const hiddenCodes = new Set<string>();
  for (const selection of cartSelections) {
    hiddenCodes.add(selection.barcode);
    if (selection.pending || !medicine || selection.medicineId !== medicine.id) continue;
    let additional = Math.max(0, selection.quantityMultiplier - 1);
    const candidates = unitLabels.filter(
      (label) => label.barcode !== selection.barcode && !hiddenCodes.has(label.barcode),
    );
    const sameBatch = selection.batchNo
      ? candidates.filter((label) => label.batchNo === selection.batchNo)
      : [];
    for (const label of [...sameBatch, ...candidates.filter((candidate) => !sameBatch.includes(candidate))]) {
      if (additional <= 0) break;
      hiddenCodes.add(label.barcode);
      additional -= 1;
    }
  }
  const rows = unitLabels.filter((label) => !hiddenCodes.has(label.barcode));
  const hiddenInCart = unitLabels.length - rows.length;

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-4xl">
      <PageHeader
        eyebrow="Barcode labels"
        title={medicine ? medicine.name : "Medicine barcodes"}
        description="Available, unexpired piece labels for this medicine. Scanned and set-quantity units are hidden while they are in the POS cart."
        actions={
          <>
            <Link href={portalHref(user?.role, "/barcodes")}>
              <Button variant="secondary">Label studio</Button>
            </Link>
            {medicine ? (
              <Link href={portalHref(user?.role, `/medicines/${medicine.id}`)}>
                <Button variant="ghost">Open medicine</Button>
              </Link>
            ) : null}
          </>
        }
      />

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : error || !medicine ? (
        <Card className="border-danger/30">
          <CardContent className="py-10 text-center text-sm text-red-100">
            {error ?? "Medicine not found."}
          </CardContent>
        </Card>
      ) : (
        <>
          {medicine.pharmacy ? (
            <div className="mb-3 flex items-center gap-2.5 rounded-xl border border-border bg-surface-subtle px-3 py-2">
              <PharmacyLogoBadge
                imageUrl={medicine.pharmacy.imageUrl}
                alt={medicine.pharmacy.name}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {medicine.pharmacy.name}
                </p>
                {medicine.pharmacy.location ? (
                  <p className="truncate text-[11px] text-muted">
                    {medicine.pharmacy.location}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
          <Card>
          <CardHeader
            title={`${rows.length} available piece label(s)`}
            subtitle={`${formatMoney(medicine.price)} per unit | ${medicine.category?.name ?? "General"}`}
            action={
              <Badge tone={rows.length === 0 ? "danger" : "success"}>
                {rows.length} available
              </Badge>
            }
          />
          <CardContent className="py-3">
            {hiddenInCart > 0 ? (
              <p className="mb-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-muted">
                {hiddenInCart} unit label(s) scanned or assigned to the current POS cart are hidden.
              </p>
            ) : null}
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No available unexpired unit labels. Receive stock with its batch and expiry to add sellable pieces.
              </p>
            ) : (
              <ul className="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
                {rows.map((label) => (
                  <li
                    key={label.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-sm"
                  >
                    <BarcodeIcon size={15} className="shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate font-mono">
                      {label.barcode}
                    </span>
                    {label.batchNo ? (
                      <Badge tone="neutral">{label.batchNo}</Badge>
                    ) : null}
                    {label.expiryDate ? (
                      <Badge tone="warning">
                        exp {label.expiryDate.slice(0, 10)}
                      </Badge>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Copy barcode ${label.barcode}`}
                      onClick={() => void copyBarcode(label)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-faint hover:text-foreground"
                    >
                      {copiedId === label.id ? (
                        <CheckIcon size={14} />
                      ) : (
                        <CopyIcon size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Download label ${label.barcode}`}
                      disabled={downloadingId !== null}
                      onClick={() => void downloadPdf(label)}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-faint hover:text-foreground disabled:opacity-60"
                    >
                      <DownloadIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        </>
      )}
    </div>
  );
}
