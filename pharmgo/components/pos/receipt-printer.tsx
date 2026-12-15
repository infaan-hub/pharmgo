"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { PrinterIcon, ChatIcon } from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import type { SaleDTO } from "@/types/api";

/** Thermal receipt view (58/80mm) with print + WhatsApp share. */
export function ReceiptPrinter({ sale }: { sale: SaleDTO }) {
  const [widthMm, setWidthMm] = React.useState<58 | 80>(80);
  const receiptText = sale.receipt ?? defaultReceiptText(sale);

  const shareWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="mx-auto w-full max-w-[420px] print:max-w-none">
      <div className="mb-3 flex justify-center print:hidden">
        <div
          role="group"
          aria-label="Receipt paper width"
          className="inline-flex rounded-full border border-white/10 bg-[#151518] p-1"
        >
          {([58, 80] as const).map((mm) => (
            <button
              key={mm}
              type="button"
              aria-pressed={widthMm === mm}
              onClick={() => setWidthMm(mm)}
              className={
                widthMm === mm
                  ? "h-7 rounded-full bg-[#4caf50] px-3 text-xs font-semibold text-white shadow-sm cursor-pointer"
                  : "h-7 rounded-full px-3 text-xs font-medium text-muted transition-colors hover:text-white cursor-pointer"
              }
            >
              {mm}mm
            </button>
          ))}
        </div>
      </div>
      <div
        className={
          widthMm === 58
            ? "receipt-paper mx-auto w-full max-w-[302px] rounded-lg border border-border bg-white p-4 text-neutral-900 shadow-lg print:max-w-none print:rounded-none print:border-0 print:shadow-none"
            : "receipt-paper mx-auto w-full max-w-[384px] rounded-lg border border-border bg-white p-5 text-neutral-900 shadow-lg print:max-w-none print:rounded-none print:border-0 print:shadow-none"
        }
      >
        <div className="text-center">
          <p className="font-display text-xl font-bold">PHARMGO PHARMACY</p>
          <p className="text-xs text-neutral-500">
            Trusted Medicine, Delivered with Care
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Sale #{sale.id}
            {sale.control_number ? ` · Control ${sale.control_number}` : ""}
          </p>
          <p className="text-xs text-neutral-500">
            {new Date(sale.created_at).toLocaleString("en-GB")}
          </p>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-1.5 text-sm">
          {sale.items.map((item) => (
            <div key={item.id} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 flex-1 truncate">
                {item.medicine_name ?? "Medicine"}{" "}
                <span className="text-neutral-500">×{item.quantity}</span>
              </span>
              <span className="font-medium">{formatMoney(item.total)}</span>
            </div>
          ))}
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />

        <div className="space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-neutral-500">Subtotal</span>
            <span>{formatMoney(sale.subtotal)}</span>
          </div>
          {Number(sale.discount) > 0 ? (
            <div className="flex justify-between">
              <span className="text-neutral-500">Discount</span>
              <span>-{formatMoney(sale.discount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-bold">
            <span>Total</span>
            <span>{formatMoney(sale.grand_total)}</span>
          </div>
          <div className="flex justify-between text-xs text-neutral-500">
            <span>
              {sale.payment_method}
              {sale.payment_status ? ` (${sale.payment_status})` : ""}
            </span>
            <span>{sale.status}</span>
          </div>
        </div>

        <div className="my-3 border-t border-dashed border-neutral-300" />
        <p className="text-center text-xs text-neutral-500">
          Thank you — get well soon.
          <br />
          PharmGo Pharmacy
        </p>
      </div>

      <div className="mt-4 flex gap-2 print:hidden">
        <Button type="button" className="flex-1" onClick={() => window.print()}>
          <PrinterIcon size={17} /> Print receipt
        </Button>
        <Button type="button" variant="secondary" className="flex-1" onClick={shareWhatsApp}>
          <ChatIcon size={17} /> WhatsApp
        </Button>
      </div>
    </div>
  );
}

function defaultReceiptText(sale: SaleDTO): string {
  const lines = [
    "PHARMGO PHARMACY",
    `Sale #${sale.id}${sale.control_number ? ` · ${sale.control_number}` : ""}`,
    "----------------------------------------",
    ...sale.items.map(
      (i) =>
        `${i.medicine_name ?? "Medicine"} x${i.quantity} — ${formatMoney(i.total)}`,
    ),
    "----------------------------------------",
    `TOTAL: ${formatMoney(sale.grand_total)}`,
    `Payment: ${sale.payment_method}${sale.payment_status ? ` (${sale.payment_status})` : ""}`,
    "Thank you — get well soon.",
  ];
  return lines.join("\n");
}
