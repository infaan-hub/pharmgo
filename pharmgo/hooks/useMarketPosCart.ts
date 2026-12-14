"use client";

// Barcode-terminal POS cart: each scan is one physical stock label, so
// duplicate scans are rejected and checkout stamps the exact sold labels.
// State is persisted to localStorage between the camera, cart, and
// receipt routes. Used by manager/dispenser portals.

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
  requiresPrescription?: boolean;
  scannedAt: string;
  /** Provisional: decoded instantly, verification still running in the
   *  background. Pending scans are excluded from totals and checkout. */
  pending?: boolean;
}

export interface MarketPosGroup {
  medicineId: string;
  medicineName: string;
  unitPrice: number;
  quantityMultiplier: number;
  quantity: number;
  total: number;
  scans: MarketPosScan[];
}

export type MarketPosPaymentMethod =
  | "cash"
  | "mobile_money"
  | "card"
  | "bank_transfer";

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
  packaging: { quantityMultiplier: number; unitId: string };
  medicine: {
    id: string;
    name: string;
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

function persistScans(scans: MarketPosScan[]) {
  try {
    window.localStorage.setItem(MARKET_POS_SCANS_KEY, JSON.stringify(scans));
  } catch {
    // ignore
  }
  notifyCartChanged();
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
  const [customer, setCustomer] = React.useState({
    fullName: "",
    email: "",
    phone: "",
    address: "",
  });
  const [prescriptionId, setPrescriptionId] = React.useState("");
  const [checkingOut, setCheckingOut] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setScans(readScans());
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
    const onStorage = () => setScans(readScans());
    window.addEventListener("storage", onStorage);
    window.addEventListener(CART_CHANGE_EVENT, onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CART_CHANGE_EVENT, onStorage);
    };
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

  /** Optimistic scan: record instantly, settle from lookup in background. */
  const addScan = React.useCallback(async (barcode: string): Promise<void> => {
    const trimmed = barcode.trim();
    if (!trimmed) return;
    setError(null);

    setScans((prev) => {
      if (prev.some((s) => s.barcode === trimmed)) {
        return prev;
      }
      const next: MarketPosScan[] = [
        ...prev,
        {
          barcode: trimmed,
          medicineId: "",
          medicineName: "Checking barcode…",
          price: 0,
          unitPrice: 0,
          quantityMultiplier: 1,
          unitId: null,
          scannedAt: new Date().toISOString(),
          pending: true,
        },
      ];
      persistScans(next);
      return next;
    });

    // Duplicate check against the latest persisted state.
    const current = readScans().filter((s) => s.barcode === trimmed);
    if (current.length > 1) {
      setScans((prev) => {
        const next = prev.filter((s, idx) => {
          if (s.barcode !== trimmed) return true;
          return prev.findIndex((x) => x.barcode === trimmed) === idx;
        });
        persistScans(next);
        return next;
      });
      const message = `Barcode ${trimmed} was already scanned.`;
      setError(message);
      throw new Error(message);
    }

    try {
      const found = await apiGet<BarcodeLookupResponse>(
        `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
        { bypassCache: true },
      );
      if (found.isSold) throw new Error(`Barcode ${trimmed} was already sold.`);
      if (!found.medicine.isActive) {
        throw new Error(`Medicine "${found.medicine.name}" is not active.`);
      }
      setScans((prev) => {
        const next = prev.map((s) =>
          s.barcode === trimmed && s.pending
            ? {
                ...s,
                medicineId: found.medicine.id,
                medicineName: found.medicine.name,
                price: Number(found.price),
                unitPrice: Number(found.medicine.price),
                quantityMultiplier: found.packaging.quantityMultiplier,
                unitId: found.packaging.unitId,
                requiresPrescription: found.medicine.requiresPrescription,
                pending: false,
              }
            : s,
        );
        persistScans(next);
        return next;
      });
    } catch (err) {
      setScans((prev) => {
        const next = prev.filter((s) => !(s.barcode === trimmed && s.pending));
        persistScans(next);
        return next;
      });
      const message = errorMessage(err);
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    }
  }, []);

  const removeScan = React.useCallback((barcode: string) => {
    setScans((prev) => {
      const next = prev.filter((s) => s.barcode !== barcode);
      persistScans(next);
      return next;
    });
  }, []);

  const clear = React.useCallback(() => {
    setScans([]);
    persistScans([]);
    setDiscount(0);
  }, [setDiscount]);

  const settled = scans.filter((s) => !s.pending);
  const subtotal = settled.reduce((sum, s) => sum + s.price, 0);
  const effectiveDiscount = Math.min(Math.max(0, discount), subtotal);
  const total = subtotal - effectiveDiscount;
  const hasRxItems = settled.some((s) => s.requiresPrescription);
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
      const data = await apiPost<CheckoutResponse>("/api/checkout/", {
        barcodes: ready.map((s) => s.barcode),
        customerFullName: customer.fullName.trim() || "Walk-in Customer",
        customerEmail: customer.email.trim() || undefined,
        customerPhone: customer.phone.trim() || undefined,
        customerAddress: customer.address.trim() || undefined,
        paymentMethod,
        discount: effectiveDiscount,
        prescriptionId: prescriptionId || undefined,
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
      } catch {
        // ignore
      }
      setScans([]);
      persistScans([]);
      setDiscountState(0);
      notifyCartChanged();
      return receipt;
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setCheckingOut(false);
    }
  }, [scans, customer, paymentMethod, effectiveDiscount, prescriptionId]);

  return {
    scans,
    settled,
    groups,
    paymentMethod,
    setPaymentMethod,
    discount,
    setDiscount,
    customer,
    setCustomer,
    prescriptionId,
    setPrescriptionId,
    addScan,
    removeScan,
    clear,
    subtotal,
    effectiveDiscount,
    total,
    hasRxItems,
    pendingCount,
    checkout,
    checkingOut,
    error,
  };
}
