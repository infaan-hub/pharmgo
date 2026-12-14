"use client";

import * as React from "react";
import { apiGet } from "@/lib/api";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Paginated, PrescriptionDTO } from "@/types/api";

export interface CheckoutCustomer {
  fullName: string;
  email: string;
  phone: string;
  address: string;
}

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

export function CustomerCheckoutFields({
  customer,
  onCustomerChange,
  paymentMethod,
  onPaymentMethodChange,
  discount,
  onDiscountChange,
  prescriptionId,
  onPrescriptionChange,
  hasRxItems,
}: {
  customer: CheckoutCustomer;
  onCustomerChange: (customer: CheckoutCustomer) => void;
  paymentMethod: string;
  onPaymentMethodChange: (method: string) => void;
  discount: number;
  onDiscountChange: (discount: number) => void;
  prescriptionId: string;
  onPrescriptionChange: (id: string) => void;
  hasRxItems?: boolean;
}) {
  const set = (patch: Partial<CheckoutCustomer>) =>
    onCustomerChange({ ...customer, ...patch });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Customer name">
          <Input
            value={customer.fullName}
            onChange={(e) => set({ fullName: e.target.value })}
            placeholder="Walk-in Customer"
          />
        </Field>
        <Field label="Phone">
          <Input
            value={customer.phone}
            onChange={(e) => set({ phone: e.target.value })}
            placeholder="07XX XXX XXX"
            inputMode="tel"
          />
        </Field>
        <Field label="Email (for receipt)">
          <Input
            type="email"
            value={customer.email}
            onChange={(e) => set({ email: e.target.value })}
            placeholder="customer@example.com"
          />
        </Field>
        <Field label="Payment method">
          <Select
            value={paymentMethod}
            onChange={(e) => onPaymentMethodChange(e.target.value)}
          >
            <option value="cash">Cash</option>
            <option value="mobile_money">Mobile money</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank transfer</option>
          </Select>
        </Field>
      </div>
      <Field label="Address / delivery note">
        <Input
          value={customer.address}
          onChange={(e) => set({ address: e.target.value })}
          placeholder="Optional — where the medicine is going"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Discount (TZS)">
          <Input
            type="number"
            min={0}
            value={discount === 0 ? "" : discount}
            onChange={(e) => onDiscountChange(Number(e.target.value) || 0)}
            placeholder="0"
          />
        </Field>
        <PrescriptionSelect
          value={prescriptionId}
          onChange={onPrescriptionChange}
          requiredRx={hasRxItems}
        />
      </div>
    </div>
  );
}
