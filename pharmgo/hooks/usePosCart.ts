"use client";

// Shared POS cart state (catalogue POS).
//
// Persisted to localStorage so /pos, /shopping-cart, and the header badge
// stay in sync across navigations. Uses authenticated `submitCheckout()`.

import * as React from "react";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import type { Medicine } from "@/types/api";

export interface CartItem {
  key: string;
  medicineId: string;
  medicineName: string;
  price: number;
  quantity: number;
  barcode?: string | null;
  requiresPrescription?: boolean;
  /** Provisional optimistic line: decoded instantly, background
   *  verification still running. Excluded from checkout until settled. */
  pending?: boolean;
}

export interface CustomerForm {
  fullName: string;
  email: string;
  phone: string;
  address: string;
}

export interface PosReceipt {
  saleId: string;
  controlNumber: string | null;
  receiptText: string;
  grandTotal: number;
  paymentMethod: string;
}

interface CheckoutResponse {
  sale: {
    id: string;
    control_number: string | null;
    grand_total: string;
    payment_method: string;
  };
  receipt: string;
  idempotentReplay?: boolean;
}

interface BarcodeLookupResponse {
  barcode: string;
  packaging: { quantityMultiplier: number; unitId: string };
  medicine: {
    id: string;
    name: string;
    price: string;
    stock: number;
    isActive: boolean;
    requiresPrescription: boolean;
  };
  price: string;
  isSold: boolean;
}

export const CART_KEY = "pg_pos_cart";
export const CART_CHANGE_EVENT = "sz-cart-change";
const CUSTOMER_KEY = "pg_pos_customer";
const IDEMPOTENCY_KEY = "pg_pos_idempotency";
const RECEIPT_KEY = "pg_pos_receipt";

function notifyCartChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CART_CHANGE_EVENT));
  }
}

function readCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    const parsed = raw ? (JSON.parse(raw) as CartItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function readPosCartCount(): number {
  return readCart()
    .filter((i) => !i.pending)
    .reduce((sum, i) => sum + i.quantity, 0);
}

export function readPosReceipt(): PosReceipt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RECEIPT_KEY);
    return raw ? (JSON.parse(raw) as PosReceipt) : null;
  } catch {
    return null;
  }
}

export function clearPosReceipt() {
  try {
    window.localStorage.removeItem(RECEIPT_KEY);
  } catch {
    // ignore
  }
}

function newIdempotencyKey(): string {
  const existing = (() => {
    try {
      return window.localStorage.getItem(IDEMPOTENCY_KEY);
    } catch {
      return null;
    }
  })();
  if (existing) return existing;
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

export function usePosCart() {
  const [items, setItems] = React.useState<CartItem[]>([]);
  const [customer, setCustomerState] = React.useState<CustomerForm>({
    fullName: "",
    email: "",
    phone: "",
    address: "",
  });
  const [discount, setDiscount] = React.useState(0);
  const [paymentMethod, setPaymentMethod] = React.useState("cash");
  const [prescriptionId, setPrescriptionId] = React.useState<string>("");
  const [checkingOut, setCheckingOut] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setItems(readCart());
    try {
      const raw = window.localStorage.getItem(CUSTOMER_KEY);
      if (raw) setCustomerState(JSON.parse(raw) as CustomerForm);
    } catch {
      // ignore
    }
    const onStorage = () => setItems(readCart());
    window.addEventListener("storage", onStorage);
    window.addEventListener(CART_CHANGE_EVENT, onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CART_CHANGE_EVENT, onStorage);
    };
  }, []);

  const persist = React.useCallback((next: CartItem[]) => {
    setItems(next);
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    notifyCartChanged();
  }, []);

  const setCustomer = React.useCallback((next: CustomerForm) => {
    setCustomerState(next);
    try {
      window.localStorage.setItem(CUSTOMER_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const addMedicine = React.useCallback(
    (medicine: Medicine) => {
      setError(null);
      setItems((prev) => {
        const existing = prev.find((i) => i.medicineId === medicine.id && !i.pending);
        const next = existing
          ? prev.map((i) =>
              i.key === existing.key ? { ...i, quantity: i.quantity + 1 } : i,
            )
          : [
              ...prev,
              {
                key: `${medicine.id}-${Date.now()}`,
                medicineId: medicine.id,
                medicineName: medicine.name,
                price: Number(medicine.price),
                quantity: 1,
                barcode: medicine.barcode,
                requiresPrescription: medicine.requires_prescription,
              },
            ];
        try {
          window.localStorage.setItem(CART_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        notifyCartChanged();
        return next;
      });
    },
    [],
  );

  /** Optimistic scan: insert a pending line instantly, settle from the
   *  barcode lookup in the background. Throws on lookup failure. */
  const addByBarcode = React.useCallback(
    async (barcode: string): Promise<string> => {
      const trimmed = barcode.trim();
      if (!trimmed) return "";
      setError(null);
      const pendingKey = `scan-${trimmed}-${Date.now()}`;
      setItems((prev) => {
        const next = [
          ...prev,
          {
            key: pendingKey,
            medicineId: "",
            medicineName: `Scanning ${trimmed}…`,
            price: 0,
            quantity: 1,
            barcode: trimmed,
            pending: true,
          },
        ];
        try {
          window.localStorage.setItem(CART_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        notifyCartChanged();
        return next;
      });

      try {
        const found = await apiGet<BarcodeLookupResponse>(
          `/api/barcodes/lookup/?barcode=${encodeURIComponent(trimmed)}`,
          { bypassCache: true },
        );
        if (found.isSold) {
          throw new Error(`Barcode ${trimmed} was already sold.`);
        }
        if (!found.medicine.isActive) {
          throw new Error(`Medicine "${found.medicine.name}" is not active.`);
        }
        setItems((prev) => {
          const hasExisting = prev.some(
            (i) => i.medicineId === found.medicine.id && !i.pending,
          );
          let next: CartItem[];
          if (hasExisting) {
            next = prev
              .filter((i) => i.key !== pendingKey)
              .map((i) =>
                i.medicineId === found.medicine.id && !i.pending
                  ? { ...i, quantity: i.quantity + found.packaging.quantityMultiplier }
                  : i,
              );
          } else {
            next = prev.map((i) =>
              i.key === pendingKey
                ? {
                    key: `${found.medicine.id}-${Date.now()}`,
                    medicineId: found.medicine.id,
                    medicineName: found.medicine.name,
                    price: Number(found.medicine.price),
                    quantity: found.packaging.quantityMultiplier,
                    barcode: found.barcode,
                    requiresPrescription: found.medicine.requiresPrescription,
                  }
                : i,
            );
          }
          try {
            window.localStorage.setItem(CART_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          notifyCartChanged();
          return next;
        });
        return found.medicine.name;
      } catch (err) {
        setItems((prev) => prev.filter((i) => i.key !== pendingKey));
        const message = errorMessage(err);
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      }
    },
    [],
  );

  const setQuantity = React.useCallback(
    (key: string, quantity: number) => {
      const next = items
        .map((i) => (i.key === key ? { ...i, quantity } : i))
        .filter((i) => i.quantity > 0);
      persist(next);
    },
    [items, persist],
  );

  const removeItem = React.useCallback(
    (key: string) => persist(items.filter((i) => i.key !== key)),
    [items, persist],
  );

  const clear = React.useCallback(() => {
    persist([]);
    setDiscount(0);
  }, [persist]);

  const subtotal = items
    .filter((i) => !i.pending)
    .reduce((sum, i) => sum + i.price * i.quantity, 0);
  const effectiveDiscount = Math.min(Math.max(0, discount), subtotal);
  const total = subtotal - effectiveDiscount;
  const hasRxItems = items.some((i) => !i.pending && i.requiresPrescription);
  const pendingCount = items.filter((i) => i.pending).length;

  const checkout = React.useCallback(async (): Promise<PosReceipt> => {
    setError(null);
    setCheckingOut(true);
    try {
      const settled = items.filter((i) => !i.pending && i.medicineId);
      if (settled.length === 0) {
        throw new Error("Add at least one settled item before checkout.");
      }
      const data = await apiPost<CheckoutResponse>("/api/checkout/", {
        items: settled.map((i) => ({
          medicineId: i.medicineId,
          quantity: i.quantity,
        })),
        customerFullName: customer.fullName.trim() || "Walk-in Customer",
        customerEmail: customer.email.trim() || undefined,
        customerPhone: customer.phone.trim() || undefined,
        customerAddress: customer.address.trim() || undefined,
        paymentMethod,
        discount: effectiveDiscount,
        prescriptionId: prescriptionId || undefined,
        idempotencyKey: newIdempotencyKey(),
      });
      const receipt: PosReceipt = {
        saleId: data.sale.id,
        controlNumber: data.sale.control_number,
        receiptText: data.receipt,
        grandTotal: Number(data.sale.grand_total),
        paymentMethod: data.sale.payment_method,
      };
      try {
        window.localStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt));
        window.localStorage.removeItem(IDEMPOTENCY_KEY);
      } catch {
        // ignore
      }
      persist([]);
      setDiscount(0);
      notifyCartChanged();
      return receipt;
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setCheckingOut(false);
    }
  }, [items, customer, paymentMethod, effectiveDiscount, prescriptionId, persist]);

  return {
    items,
    customer,
    setCustomer,
    discount,
    setDiscount,
    paymentMethod,
    setPaymentMethod,
    prescriptionId,
    setPrescriptionId,
    addMedicine,
    addByBarcode,
    setQuantity,
    removeItem,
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
