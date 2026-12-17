"use client";

// Barcode-terminal POS cart: each scan is one physical stock label, so
// duplicate scans are rejected and checkout stamps the exact sold labels.
// State is persisted to localStorage between the camera, prescription,
// cart, and receipt routes. Used by manager/dispenser portals.

import * as React from "react";
import { apiGet, apiPost, errorMessage } from "@/lib/api";

export interface MarketPosScan {
  barcode: string;
  /** Empty while `pending` (optimistic); filled by settle. */
  medicineId: string;
  medicineName: string;
  /** Price of the scanned package (unit price × quantity multiplier). */
  price: number;
  unitPrice: number;
  quantityMultiplier: number;
  unitId: string | null;
  /** Package-count display metadata captured from lookup. */
  unitOfMeasure?: string | null;
  packageSize?: number | null;
  batchNo?: string | null;
  expiryDate?: string | null;
  requiresPrescription?: boolean;
  scannedAt: string;
  /** Provisional: decoded instantly, verification still running in the
   *  background. Pending scans are excluded from totals and checkout. */
  pending?: boolean;
}

export interface MarketPosScanResult {
  barcode: string;
  medicineId: string;
  medicineName: string;
  requiresPrescription: boolean;
}

export interface MarketPosGroup {
  medicineId: string;
  medicineName: string;
  unitPrice: number;
  quantityMultiplier: number;
  quantity: number;
  unitOfMeasure: string | null;
  packageSize: number | null;
  total: number;
  scans: MarketPosScan[];
}

export type MarketPosPaymentMethod =
  | "cash"
  | "mobile_money"
  | "card"
  | "bank_transfer";

export interface MarketPosPrescription {
  id: string;
  medicineIds: string[];
}

export interface MarketPosReceipt {
  saleId: string;
  controlNumber: string | null;
  receiptText: string;
  grandTotal: number;
  paymentMethod: string;
  scannedCount: number;
}

interface BarcodeLookupResponse {
  barcode: string;
  packaging: { quantityMultiplier: number; unitId: string; isPrimary: boolean };
  batchNo: string | null;
  expiryDate: string | null;
  availableUnits: number;
  medicine: {
    id: string;
    name: string;
    unitOfMeasure: string;
    packageSize?: number | null;
    unitPrice: string;
    price: string;
    isActive: boolean;
    requiresPrescription: boolean;
  };
  price: string;
  isSold: boolean;
}

interface CheckoutResponse {
  sale: {
    id: string;
    control_number: string | null;
    grand_total: string;
    payment_method: string;
  };
  receipt: string;
}

export const MARKET_POS_SCANS_KEY = "pg_market_pos_scans";
export const MARKET_POS_PAYMENT_KEY = "pg_market_pos_payment";
export const MARKET_POS_DISCOUNT_KEY = "pg_market_pos_discount";
export const MARKET_POS_RECEIPT_KEY = "pg_market_pos_receipt";
export const MARKET_POS_PRESCRIPTION_KEY = "pg_market_pos_prescription";
const IDEMPOTENCY_KEY = "pg_market_pos_idempotency";
const CART_CHANGE_EVENT = "sz-cart-change";

function notifyCartChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CART_CHANGE_EVENT));
  }
}

function readScans(): MarketPosScan[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MARKET_POS_SCANS_KEY);
    const parsed = raw ? (JSON.parse(raw) as MarketPosScan[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readPrescription(): MarketPosPrescription | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MARKET_POS_PRESCRIPTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketPosPrescription> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const id = typeof parsed.id === "string" ? parsed.id : "";
    if (!/^\d+$/.test(id)) return null;
    const medicineIds = Array.isArray(parsed.medicineIds)
      ? parsed.medicineIds.filter((v): v is string => typeof v === "string")
      : [];
    return { id, medicineIds };
  } catch {
    return null;
  }
}

export function readMarketPosScanCount(): number {
  return readScans().filter((s) => !s.pending).length;
}

export function readMarketPosReceipt(): MarketPosReceipt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MARKET_POS_RECEIPT_KEY);
    return raw ? (JSON.parse(raw) as MarketPosReceipt) : null;
  } catch {
    return null;
  }
}

function newIdempotencyKey(): string {
  try {
    const existing = window.localStorage.getItem(IDEMPOTENCY_KEY);
    if (existing) return existing;
  } catch {
    // ignore
  }
  const key =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `pos-${crypto.randomUUID()}`
      : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    window.localStorage.setItem(IDEMPOTENCY_KEY, key);
  } catch {
    // ignore
  }
  return key;
}

export function useMarketPosCart() {
  const [scans, setScans] = React.useState<MarketPosScan[]>([]);
  const [paymentMethod, setPaymentMethodState] =
    React.useState<MarketPosPaymentMethod>("cash");
  const [discount, setDiscountState] = React.useState(0);
  const [prescription, setPrescriptionState] =
    React.useState<MarketPosPrescription | null>(null);
  const [hydrated, setHydrated] = React.useState(false);
  const [checkingOut, setCheckingOut] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setScans(readScans());
    setPrescriptionState(readPrescription());
    try {
      const pm = window.localStorage.getItem(MARKET_POS_PAYMENT_KEY);
      if (pm === "cash" || pm === "mobile_money" || pm === "card" || pm === "bank_transfer") {
        setPaymentMethodState(pm);
      }
      const d = window.localStorage.getItem(MARKET_POS_DISCOUNT_KEY);
      if (d) setDiscountState(Number(d) || 0);
    } catch {
      // ignore
    }
    setHydrated(true);
    const sync = () => {
      setScans(readScans());
      setPrescriptionState(readPrescription());
    };
    window.addEventListener("storage", sync);
    window.addEventListener(CART_CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CART_CHANGE_EVENT, sync);
    };
  }, []);

  const applyScans = React.useCallback((next: MarketPosScan[]) => {
    try {
      window.localStorage.setItem(MARKET_POS_SCANS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setScans(next);
    notifyCartChanged();
  }, []);

  const setPaymentMethod = React.useCallback((method: MarketPosPaymentMethod) => {
    setPaymentMethodState(method);
    try {
      window.localStorage.setItem(MARKET_POS_PAYMENT_KEY, method);
    } catch {
      // ignore
    }
  }, []);

  const setDiscount = React.useCallback((value: number) => {
    setDiscountState(value);
    try {
      window.localStorage.setItem(MARKET_POS_DISCOUNT_KEY, String(value));
    } catch {
      // ignore
    }
  }, []);

  const setPrescription = React.useCallback(
    (id: string, medicineIds: string[]) => {
      const next: MarketPosPrescription = {
        id: String(id),
        medicineIds: Array.from(new Set(medicineIds.map(String))),
      };
      setPrescriptionState(next);
      try {
        window.localStorage.setItem(
          MARKET_POS_PRESCRIPTION_KEY,
          JSON.stringify(next),
        );
      } catch {
        // ignore
      }
    },
    [],
  );

  const clearPrescription = React.useCallback(() => {
    setPrescriptionState(null);
    try {
      window.localStorage.removeItem(MARKET_POS_PRESCRIPTION_KEY);
    } catch {
      // ignore
    }
  }, []);

  /** Optimistic scan: record instantly, settle from lookup in background.
   *  Resolves with the settled medicine so callers can route Rx items. */
  const addScan = React.useCallback(
    async (
      barcode: string,
      options?: { quantityMultiplier?: number },
    ): Promise<MarketPosScanResult> => {
      const trimmed = barcode.trim();
      if (!trimmed) throw new Error("A barcode is required.");
      setError(null);

      const before = readScans();
      const existing = before.find((s) => s.barcode === trimmed);
      if (existing) {
        // A prior sale can leave a stale local entry behind (for example,
        // when payment completed in another POS flow or another tab). Verify
        // settled entries with the server before treating them as an active
        // duplicate, then purge sold labels from this device's saved cart.
        if (!existing.pending) {
          let alreadySold = false;
          try {
            const found = await apiGet<BarcodeLookupResponse>(
              `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
              { bypassCache: true },
            );
            alreadySold = found.isSold;
          } catch {
            // Preserve the duplicate response if the lookup itself failed;
            // never discard a potentially valid cart entry on network errors.
          }
          if (alreadySold) {
            applyScans(readScans().filter((scan) => scan.barcode !== trimmed));
            const message = `Barcode ${trimmed} was already sold. Its stale cart entry has been removed.`;
            setError(message);
            throw new Error(message);
          }
        }
        const message = `Barcode ${trimmed} is already in this cart.`;
        setError(message);
        throw new Error(message);
      }

      const pendingScan: MarketPosScan = {
        barcode: trimmed,
        medicineId: "",
        medicineName: "Checking barcode…",
        price: 0,
        unitPrice: 0,
        quantityMultiplier: 1,
        unitId: null,
        scannedAt: new Date().toISOString(),
        pending: true,
      };
      applyScans([...before, pendingScan]);

      try {
        const found = await apiGet<BarcodeLookupResponse>(
          `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
          { bypassCache: true },
        );
        const requestedMultiplier = options?.quantityMultiplier;
        if (found.isSold) throw new Error(`Barcode ${trimmed} was already sold.`);
        if (found.packaging.isPrimary || found.packaging.quantityMultiplier !== 1) {
          throw new Error("Scan an available single-unit label. Package and catalogue barcodes cannot be added to POS.");
        }
        if (!found.batchNo || !found.expiryDate) {
          throw new Error(`Barcode ${trimmed} has no batch and expiry record. Ask a manager to assign the stock batch before selling it.`);
        }
        if (new Date(found.expiryDate).getTime() <= Date.now()) {
          throw new Error(`Barcode ${trimmed} belongs to expired stock and cannot be sold.`);
        }
        if (!Number.isInteger(requestedMultiplier ?? 1) || (requestedMultiplier ?? 1) < 1) {
          throw new Error("Set quantity must be a positive whole number.");
        }
        const alreadyInCart = readScans()
          .filter((scan) => scan.barcode !== trimmed && scan.medicineId === found.medicine.id && !scan.pending)
          .reduce((total, scan) => total + scan.quantityMultiplier, 0);
        if (alreadyInCart + (requestedMultiplier ?? 1) > found.availableUnits) {
          throw new Error(`Only ${Math.max(0, found.availableUnits - alreadyInCart)} unexpired unit(s) remain available for this medicine.`);
        }
        if (!found.medicine.isActive) {
          throw new Error(`Medicine "${found.medicine.name}" is not active.`);
        }
        const originalMultiplier = found.packaging.quantityMultiplier;
        const multiplier = requestedMultiplier ?? originalMultiplier;
        const unitPrice = Number(found.medicine.unitPrice);
        const linePrice = unitPrice * multiplier;
        const latest = readScans();
        applyScans(
          latest.map((s) =>
            s.barcode === trimmed && s.pending
              ? {
                  ...s,
                  medicineId: found.medicine.id,
                  medicineName: found.medicine.name,
                  price: linePrice,
                  unitPrice,
                  quantityMultiplier: multiplier,
                  unitId: found.packaging.unitId,
                  unitOfMeasure: found.medicine.unitOfMeasure,
                  packageSize: found.medicine.packageSize ?? null,
                  batchNo: found.batchNo,
                  expiryDate: found.expiryDate,
                  requiresPrescription: found.medicine.requiresPrescription,
                  pending: false,
                }
              : s,
          ),
        );
        return {
          barcode: trimmed,
          medicineId: found.medicine.id,
          medicineName: found.medicine.name,
          requiresPrescription: found.medicine.requiresPrescription,
        };
      } catch (err) {
        applyScans(
          readScans().filter((s) => !(s.barcode === trimmed && s.pending)),
        );
        const message = errorMessage(err);
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      }
    },
    [applyScans],
  );

  const removeScan = React.useCallback(
    (barcode: string) => {
      applyScans(readScans().filter((s) => s.barcode !== barcode));
    },
    [applyScans],
  );

  const clear = React.useCallback(() => {
    applyScans([]);
    setDiscount(0);
    clearPrescription();
  }, [applyScans, setDiscount, clearPrescription]);

  const settled = scans.filter((s) => !s.pending);
  const subtotal = settled.reduce((sum, s) => sum + s.price, 0);
  const effectiveDiscount = Math.min(Math.max(0, discount), subtotal);
  const total = subtotal - effectiveDiscount;
  const rxMedicineIds: string[] = [];
  for (const scan of settled) {
    if (
      scan.requiresPrescription &&
      scan.medicineId &&
      !rxMedicineIds.includes(scan.medicineId)
    ) {
      rxMedicineIds.push(scan.medicineId);
    }
  }
  const hasRxItems = rxMedicineIds.length > 0;
  const prescriptionCoversRx =
    !hasRxItems ||
    (prescription !== null &&
      rxMedicineIds.every((id) => prescription.medicineIds.includes(id)));
  const pendingCount = scans.length - settled.length;

  const groups = React.useMemo<MarketPosGroup[]>(() => {
    const map = new Map<string, MarketPosGroup>();
    for (const scan of settled) {
      const key = `${scan.medicineId}:${scan.quantityMultiplier}`;
      const group = map.get(key) ?? {
        medicineId: scan.medicineId,
        medicineName: scan.medicineName,
        unitPrice: scan.unitPrice,
        quantityMultiplier: scan.quantityMultiplier,
        quantity: 0,
        unitOfMeasure: scan.unitOfMeasure ?? null,
        packageSize: scan.packageSize ?? null,
        total: 0,
        scans: [],
      };
      group.quantity += scan.quantityMultiplier;
      group.total += scan.price;
      group.scans.push(scan);
      map.set(key, group);
    }
    return Array.from(map.values());
  }, [settled.length, scans]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkout = React.useCallback(async (): Promise<MarketPosReceipt> => {
    setError(null);
    setCheckingOut(true);
    try {
      const ready = scans.filter((s) => !s.pending);
      if (ready.length === 0) {
        throw new Error("Scan at least one settled label before checkout.");
      }
      const neededRx = Array.from(
        new Set(
          ready
            .filter((s) => s.requiresPrescription && s.medicineId)
            .map((s) => s.medicineId),
        ),
      );
      let prescriptionId: string | undefined;
      if (neededRx.length > 0) {
        if (
          !prescription ||
          !neededRx.every((id) => prescription.medicineIds.includes(id))
        ) {
          throw new Error(
            "Capture a prescription for the Rx items in this cart before checkout.",
          );
        }
        prescriptionId = prescription.id;
      }
      const data = await apiPost<CheckoutResponse>("/api/checkout/", {
        barcodes: ready.map((s) => ({
          barcode: s.barcode,
          quantity: s.quantityMultiplier,
        })),
        paymentMethod,
        discount: effectiveDiscount,
        prescriptionId,
        idempotencyKey: newIdempotencyKey(),
      });
      const receipt: MarketPosReceipt = {
        saleId: data.sale.id,
        controlNumber: data.sale.control_number,
        receiptText: data.receipt,
        grandTotal: Number(data.sale.grand_total),
        paymentMethod: data.sale.payment_method,
        scannedCount: ready.length,
      };
      try {
        window.localStorage.setItem(MARKET_POS_RECEIPT_KEY, JSON.stringify(receipt));
        window.localStorage.removeItem(IDEMPOTENCY_KEY);
        window.localStorage.removeItem(MARKET_POS_DISCOUNT_KEY);
        window.localStorage.removeItem(MARKET_POS_PRESCRIPTION_KEY);
      } catch {
        // ignore
      }
      applyScans([]);
      setDiscountState(0);
      setPrescriptionState(null);
      return receipt;
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setCheckingOut(false);
    }
  }, [scans, paymentMethod, effectiveDiscount, prescription, applyScans]);

  return {
    scans,
    settled,
    groups,
    hydrated,
    paymentMethod,
    setPaymentMethod,
    discount,
    setDiscount,
    prescription,
    setPrescription,
    addScan,
    removeScan,
    clear,
    subtotal,
    effectiveDiscount,
    total,
    hasRxItems,
    rxMedicineIds,
    prescriptionCoversRx,
    pendingCount,
    checkout,
    checkingOut,
    error,
  };
}
