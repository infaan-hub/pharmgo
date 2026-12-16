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

interface StudioMedicine {
  id: string;
  name: string;
  barcode: string;
  barcodeLabelSize?: string;
  price: string;
  stock: number;
  category: { id: string; name: string } | null;
  barcodes: StudioBarcode[];
}

/** Codes already sitting in the POS cart: scanned, not yet paid. */
function readCartScannedCodes(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(MARKET_POS_SCANS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return new Set();
    const codes = parsed
      .map((row) =>
        row && typeof row === "object" && typeof (row as { barcode?: unknown }).barcode === "string"
          ? (row as { barcode: string }).barcode
          : null,
      )
      .filter((v): v is string => Boolean(v));
    return new Set(codes);
  } catch {
    return new Set();
  }
}

async function copyText(value: string): Promise<boolean> {  try {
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
  const [scannedCodes, setScannedCodes] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    setScannedCodes(readCartScannedCodes());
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
  }, [params.id]);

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
      if (label.batchNo) qs.set("batch_no", label.batchNo);
      if (label.expiryDate) qs.set("expiry_date", label.expiryDate.slice(0, 10));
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
        (b) => !b.isPrimary && b.quantityMultiplier === 1,
      )
    : [];
  const rows = unitLabels.filter((b) => !scannedCodes.has(b.barcode));
  const hiddenInCart = unitLabels.length - rows.length;

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-4xl">
      <PageHeader
        eyebrow="Barcode labels"
        title={medicine ? medicine.name : "Medicine barcodes"}
        description="Every unsold stock label of this medicine: the primary code and each unit/pack label."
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
        <Card>
          <CardHeader
            title={`${rows.length} unit label(s)`}
            subtitle={`${formatMoney(medicine.price)} · ${medicine.stock} in stock · ${medicine.category?.name ?? "General"} · primary ${medicine.barcode}`}
            action={
              <Badge tone={medicine.stock === 0 ? "danger" : "success"}>
                {medicine.stock} units
              </Badge>
            }
          />
          <CardContent className="py-3">
            {hiddenInCart > 0 ? (
              <p className="mb-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-muted">
                {hiddenInCart} label(s) already in the POS cart are hidden.
              </p>
            ) : null}
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                No available unit labels. Add stock to mint them.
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
      )}
    </div>
  );
}
