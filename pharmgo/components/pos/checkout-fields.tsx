"use client";

import * as React from "react";
import { apiGet } from "@/lib/api";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  BuildingIcon,
  CardIcon,
  CashIcon,
  CheckIcon,
  PhoneIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { MarketPosPaymentMethod } from "@/hooks/useMarketPosCart";
import type { Paginated, PrescriptionDTO } from "@/types/api";

export function PrescriptionSelect({
  value,
  onChange,
  requiredRx,
}: {
  value: string;
  onChange: (value: string) => void;
  requiredRx?: boolean;
}) {
  const [prescriptions, setPrescriptions] = React.useState<PrescriptionDTO[]>([]);

  React.useEffect(() => {
    apiGet<Paginated<PrescriptionDTO>>(
      "/api/prescriptions/?status=approved&page_size=50",
      { bypassCache: true },
    )
      .then((d) => setPrescriptions(d.results ?? []))
      .catch(() => setPrescriptions([]));
  }, []);

  return (
    <Field
      label={requiredRx ? "Approved prescription (required for Rx items)" : "Prescription reference (optional)"}
      hint="Rx medicines can only be sold against an approved, linked prescription."
    >
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">No prescription attached</option>
        {prescriptions.map((p) => (
          <option key={p.id} value={p.id}>
            Rx #{p.id}
            {p.patient_name ? ` — ${p.patient_name}` : ""}
            {p.linked_medicine_names.length
              ? ` (${p.linked_medicine_names.join(", ")})`
              : ""}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export const PAYMENT_METHOD_OPTIONS = [
  {
    value: "cash" as MarketPosPaymentMethod,
    label: "Cash",
    description: "Counter cash",
    icon: CashIcon,
  },
  {
    value: "mobile_money" as MarketPosPaymentMethod,
    label: "Mobile money",
    description: "M-Pesa / Tigo",
    icon: PhoneIcon,
  },
  {
    value: "card" as MarketPosPaymentMethod,
    label: "Card",
    description: "Terminal",
    icon: CardIcon,
  },
  {
    value: "bank_transfer" as MarketPosPaymentMethod,
    label: "Bank",
    description: "Transfer",
    icon: BuildingIcon,
  },
];

export function PaymentMethodPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (method: MarketPosPaymentMethod) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Payment method"
      className="grid grid-cols-2 gap-2"
    >
      {PAYMENT_METHOD_OPTIONS.map((option) => {
        const active = value === option.value;
        const Icon = option.icon;
        return (
          <label
            key={option.value}
            data-payment-option={option.value}
            data-active={active ? "true" : "false"}
            className={cn(
              "flex cursor-pointer items-center gap-1.5 rounded-2xl border px-2 py-2.5 transition-colors sm:px-2.5",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40",
              active
                ? "border-primary bg-primary/10"
                : "border-white/10 bg-white/[0.03] hover:border-white/20",
            )}
          >
            <input
              type="radio"
              name="payment-method"
              value={option.value}
              checked={active}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-xl",
                active ? "bg-primary/20 text-primary" : "bg-white/[0.06] text-muted",
              )}
            >
              <Icon size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-tight text-foreground">
                {option.label}
              </span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted">
                {option.description}
              </span>
            </span>
            <span
              className={cn(
                "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                active
                  ? "border-primary bg-primary text-canvas"
                  : "border-white/20",
              )}
            >
              {active ? <CheckIcon size={9} /> : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function PaymentCheckoutFields({
  paymentMethod,
  onPaymentMethodChange,
  discount,
  onDiscountChange,
  prescriptionId,
  onPrescriptionChange,
  hasRxItems,
}: {
  paymentMethod: string;
  onPaymentMethodChange: (method: MarketPosPaymentMethod) => void;
  discount: number;
  onDiscountChange: (discount: number) => void;
  prescriptionId?: string;
  onPrescriptionChange?: (id: string) => void;
  hasRxItems?: boolean;
}) {
  return (
    <div className="space-y-4">
      <PaymentMethodPicker
        value={paymentMethod}
        onChange={onPaymentMethodChange}
      />
      <Field label="Discount (optional)">
        <Input
          type="number"
          min={0}
          inputMode="numeric"
          value={discount === 0 ? "" : discount}
          onChange={(e) => onDiscountChange(Math.max(0, Number(e.target.value) || 0))}
          placeholder="0"
        />
      </Field>
      {hasRxItems && onPrescriptionChange ? (
        <PrescriptionSelect
          value={prescriptionId ?? ""}
          onChange={onPrescriptionChange}
          requiredRx
        />
      ) : null}
    </div>
  );
}
