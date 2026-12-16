"use client";

// Scan an existing barcode (SKU) and register it as an additional label
// for the medicine it belongs to.

import * as React from "react";
import { useRouter } from "next/navigation";
import { BarcodeCameraScanner } from "@/components/barcode-camera-scanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { portalHref } from "@/lib/auth/roles";

interface LookupResult {
  medicine: { id: string; name: string };
  packaging: { unitId: string; quantityMultiplier: number };
  batchNo: string | null;
  expiryDate: string | null;
}

export default function NewMedicineSkuPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const [lastCode, setLastCode] = React.useState<string | null>(null);

  const handleScan = async (code: string) => {
    try {
      const found = await apiGet<LookupResult>(
        `/api/barcodes/lookup/?barcode=${encodeURIComponent(code.trim())}`,
      );
      await apiPost("/api/barcodes/", {
        medicine_id: found.medicine.id,
        unit_id: found.packaging.unitId,
        quantity_multiplier: found.packaging.quantityMultiplier,
        batch_no: found.batchNo ?? undefined,
        expiry_date: found.expiryDate ?? undefined,
      });
      toast(`Barcode cloned for ${found.medicine.name}.`);
      setLastCode(code.trim());
    } catch (err) {
      toast(errorMessage(err), "error");
      throw err;
    }
  };

  return (
    <div className="mx-auto w-full max-w-[860px] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
            Medicines
          </p>
          <h1 className="font-display text-xl font-bold tracking-tight text-white">
            Scan SKU
          </h1>
          <p className="mt-1 max-w-2xl text-xs text-muted">
            Scan an existing barcode. The system resolves it to its medicine
            and registers a new label (barcode) for that medicine, keeping its
            unit, multiplier, batch, and expiry.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() =>
            router.push(portalHref(user?.role, "/medicines/new"))
          }
        >
          Back to add medicine
        </Button>
      </div>

      <Card>
        <CardHeader
          title="Camera scanner"
          subtitle="Point the camera at a barcode, or type the code manually."
        />
        <CardContent className="py-4">
          <BarcodeCameraScanner
            title="Camera scanner"
            continuous={false}
            onScan={handleScan}
            onClose={() => router.push(portalHref(user?.role, "/medicines/new"))}
          />
          {lastCode ? (
            <p className="mt-3 rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
              {lastCode} registered as an additional barcode.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
