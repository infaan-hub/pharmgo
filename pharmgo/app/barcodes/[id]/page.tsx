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
import { PrinterIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";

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
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [medicine, setMedicine] = React.useState<StudioMedicine | null>(null);
  const [label, setLabel] = React.useState<StudioMedicine["barcodes"][number] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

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
        description="One physical unit/pack label. Print single labels from the studio or this page."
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
              <a
                href={`/api/barcodes/label/?barcode=${encodeURIComponent(label.barcode)}&name=${encodeURIComponent(medicine.name)}&price=${encodeURIComponent(medicine.price)}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button>
                  <PrinterIcon size={16} /> Print this label (PDF)
                </Button>
              </a>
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
