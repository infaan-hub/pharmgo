"use client";

// Single label detail: renders the Code-128 canvas for one unit/pack label.

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiGet, errorMessage } from "@/lib/api";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckIcon, CopyIcon, DownloadIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { downloadAuthorizedFile, saveBlob } from "@/lib/download";
import { useToast } from "@/components/ui/toast";

interface StudioMedicine {
  id: string;
  name: string;
  barcode: string;
  barcodeLabelSize?: string;
  price: string;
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

export default function BarcodeLabelPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [medicine, setMedicine] = React.useState<StudioMedicine | null>(null);
  const [label, setLabel] = React.useState<StudioMedicine["barcodes"][number] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<StudioMedicine[]>("/api/barcodes/", { bypassCache: true })
      .then((rows) => {
        if (cancelled) return;
        for (const med of rows) {
          const found = med.barcodes.find((b) => b.id === params.id);
          if (found) {
            setMedicine(med);
            setLabel(found);
            return;
          }
          if (med.id === params.id || med.barcode === params.id) {
            setMedicine(med);
            setLabel({
              id: params.id,
              barcode: med.barcode,
              unitId: null,
              quantityMultiplier: 1,
              isPrimary: true,
              batchNo: null,
              expiryDate: null,
            });
            return;
          }
        }
        setError("Label not found (it may already be sold).");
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

  const downloadPdf = async () => {
    if (!medicine || !label) return;
    setDownloading(true);
    try {
      const qs = new URLSearchParams({
        barcode: label.barcode,
        name: medicine.name,
        price: medicine.price,
      });
      if (medicine.barcodeLabelSize) qs.set("size", medicine.barcodeLabelSize);
      if (label.batchNo) qs.set("batch_no", label.batchNo);
      if (label.expiryDate) {
        qs.set("expiry_date", label.expiryDate.slice(0, 10));
      }
      const { blob, filename } = await downloadAuthorizedFile(
        `/api/barcodes/label/?${qs.toString()}`,
      );
      saveBlob(blob, filename ?? `label-${label.barcode}.pdf`);
      toast("Label PDF downloaded.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDownloading(false);
    }
  };

  const copyBarcode = async () => {
    if (!label) return;
    const value = label.barcode;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      // Fallback for non-secure contexts / browsers without Clipboard API.
      try {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        ok = document.execCommand("copy");
        textarea.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      toast("Barcode copied.");
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast("Copy failed — select the barcode manually.", "error");
    }
  };

  React.useEffect(() => {
    if (!label || !canvasRef.current) return;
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
            text: label.barcode,
            scale: 4,
            height: 12,
            includetext: true,
            textxalign: "center",
          });
        }
      } catch {
        // canvas rendering is decorative; the PDF print path still works
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [label]);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        eyebrow="Barcode label"
        title={medicine ? medicine.name : "Label"}
        description="One physical unit/pack label. Download it as a PDF from the studio or this page."
        actions={
          <Link href={portalHref(user?.role, "/barcodes")}>
            <Button variant="secondary">Label studio</Button>
          </Link>
        }
      />

      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : error || !medicine || !label ? (
        <Card className="border-danger/30">
          <CardContent className="py-10 text-center text-sm text-red-100">
            {error ?? "Label not found."}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title={medicine.name}
            subtitle={`${formatMoney(medicine.price)} · ${medicine.barcodeLabelSize ?? ""}`}
            action={
              label.isPrimary ? <Badge tone="primary">Primary code</Badge> : <Badge>Unit label</Badge>
            }
          />
          <CardContent className="space-y-4 py-5">
            <div className="flex justify-center rounded-2xl bg-white p-4">
              <canvas ref={canvasRef} className="max-w-full" />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-faint">Barcode</dt>
                <dd className="font-semibold text-foreground">{label.barcode}</dd>
              </div>
              <div>
                <dt className="text-faint">Pack</dt>
                <dd className="font-semibold text-foreground">
                  {label.unitId ?? "Each"} ×{label.quantityMultiplier}
                </dd>
              </div>
              <div>
                <dt className="text-faint">Batch</dt>
                <dd className="font-semibold text-foreground">{label.batchNo ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-faint">Expiry</dt>
                <dd className="font-semibold text-foreground">
                  {label.expiryDate ? label.expiryDate.slice(0, 10) : "—"}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button loading={downloading} onClick={() => void downloadPdf()}>
                <DownloadIcon size={16} /> Download PDF
              </Button>
              <Button variant="secondary" onClick={() => void copyBarcode()}>
                {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Link href={portalHref(user?.role, `/medicines/${medicine.id}`)}>
                <Button variant="secondary">Open medicine</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
