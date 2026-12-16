"use client";

// Set quantity screen for piece-unit medicines scanned at the POS camera.
// Confirming adds one cart scan with quantityMultiplier = N, then routes
// to the cart.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { apiGet, errorMessage } from "@/lib/api";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

interface LookupResult {
  medicine: { id: string; name: string; unitOfMeasure: string };
  packaging: { quantityMultiplier: number; isPrimary: boolean };
  stock: number;
  availableUnits: number;
  expiryDate: string | null;
  batchNo: string | null;
}

export default function SetPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const [barcode, setBarcode] = React.useState("");
  const [quantity, setQuantity] = React.useState(1);
  const [lookup, setLookup] = React.useState<LookupResult | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setBarcode(params.get("barcode") ?? "");
  }, []);

  React.useEffect(() => {
    if (!barcode) return;
    let cancelled = false;
    setLoading(true);
    apiGet<LookupResult>(
      `/api/barcodes/lookup/?barcode=${encodeURIComponent(barcode)}`,
      { bypassCache: true },
    )
      .then((data) => {
        if (cancelled) return;
        setLookup(data);
      })
      .catch(() => {
        if (!cancelled) setLookup(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [barcode]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[860px] space-y-4">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted">
            Loading set screen…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!lookup) {
    return (
      <div className="mx-auto w-full max-w-[860px] space-y-4">
        <Card>
          <CardContent className="py-8 text-center text-sm text-red-100">
            Barcode not found or not accessible.
          </CardContent>
        </Card>
      </div>
    );
  }

  const medicine = lookup.medicine;
  const validUnitLabel =
    !lookup.packaging.isPrimary && lookup.packaging.quantityMultiplier === 1;
  const expired = Boolean(
    lookup.expiryDate && new Date(lookup.expiryDate).getTime() <= Date.now(),
  );
  const batchTracked = Boolean(lookup.batchNo && lookup.expiryDate);
  const reservedInCart = cart.settled
    .filter((scan) => scan.medicineId === lookup.medicine.id)
    .reduce((total, scan) => total + scan.quantityMultiplier, 0);
  const max = Math.max(0, lookup.availableUnits - reservedInCart);

  const confirm = async () => {
    try {
      await cart.addScan(barcode, { quantityMultiplier: quantity });
      toast(`Added ${quantity} ${medicine.name} unit(s).`);
      router.push(portalHref(user?.role, "/pos/carts"));
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div className="mx-auto w-full max-w-[860px] space-y-4">
      <Card>
        <CardHeader
          title="Set quantity"
          subtitle={`${lookup.medicine.name} — choose how many ${lookup.medicine.unitOfMeasure} to add.`}
        />
        <CardContent className="space-y-4 py-4">
          {!validUnitLabel ? (
            <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
              Scan a single-unit stock label. Package and catalogue barcodes are not available for POS.
            </p>
          ) : expired ? (
            <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
              This batch is expired and cannot be sold.
            </p>
          ) : !batchTracked ? (
            <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-yellow-100">
              This stock has no batch and expiry record. Ask a manager to assign its batch before selling.
            </p>
          ) : null}
          <p className="text-sm text-muted">
            Available unexpired pieces: <strong className="text-foreground">{max}</strong>. Setting a quantity above one assigns matching available unit labels to this sale.
          </p>
          <label className="block text-sm font-semibold text-foreground" htmlFor="set-quantity">
            Quantity in units/pieces (default 1, max {max})
          </label>
          <Input
            id="set-quantity"
            type="number"
            min={1}
            max={max}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
          />
          <Button
            onClick={() => void confirm()}
            disabled={!validUnitLabel || !batchTracked || expired || max < 1 || quantity < 1 || quantity > max}
          >
            Confirm
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
