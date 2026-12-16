"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import {
  ChatIcon,
  CheckIcon,
  PlusIcon,
  PrinterIcon,
  XIcon,
} from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SaleDTO } from "@/types/api";

type ReceiptPrinterStage = "processing" | "printing" | "complete";

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  mobile_money: "Mobile money",
  card: "Card",
  bank_transfer: "Bank transfer",
};

const receiptToothCount = 40;
const receiptToothDepth = 4;
const receiptToothPoints = Array.from(
  { length: receiptToothCount * 2 },
  (_, index) => {
    const x = 100 - ((index + 1) * 100) / (receiptToothCount * 2);
    const y = index % 2 === 0 ? "100%" : `calc(100% - ${receiptToothDepth}px)`;
    return `${x}% ${y}`;
  },
).join(", ");
const receiptClipPath = `polygon(0 0, 100% 0, 100% calc(100% - ${receiptToothDepth}px), ${receiptToothPoints})`;

function paymentLabel(method: string): string {
  return PAYMENT_LABELS[method] ?? method.replaceAll("_", " ");
}

function formatReceiptDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Tactile thermal-printer receipt: a machine with a live status screen and
 * a serrated paper receipt that feeds out after checkout. Only the paper is
 * printed.
 */
export function ReceiptPrinter({
  sale,
  loading = false,
  error = null,
}: {
  sale: SaleDTO | null;
  loading?: boolean;
  error?: string | null;
}) {
  const { user } = useAuth();
  const [widthMm, setWidthMm] = React.useState<58 | 80>(80);
  const [stage, setStage] = React.useState<ReceiptPrinterStage>(
    loading ? "processing" : "printing",
  );

  React.useEffect(() => {
    if (loading) {
      setStage("processing");
      return;
    }
    if (!sale) {
      setStage("complete");
      return;
    }
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setStage("complete");
      return;
    }
    setStage("printing");
    const timer = window.setTimeout(() => setStage("complete"), 2700);
    return () => window.clearTimeout(timer);
  }, [loading, sale]);

  const receiptText = sale ? sale.receipt ?? defaultReceiptText(sale) : "";
  const dateLabel = sale ? formatReceiptDate(sale.created_at) : "";
  const itemCount = sale
    ? sale.items.reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const paid = Boolean(sale?.payment_confirmed) || sale?.status === "completed";
  const statusLabel = error
    ? "Receipt unavailable"
    : !sale
      ? "Processing your order"
      : stage === "printing"
        ? "Printing your receipt"
        : "Order complete";

  const shareWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <section
      aria-label={sale ? `Receipt printer for sale ${sale.id}` : "Receipt printer"}
      className="receipt-page relative mx-auto flex w-full max-w-[420px] flex-col items-center print:max-w-none"
    >
      <div className="relative w-full">
        <div className="receipt-machine relative isolate w-full overflow-hidden rounded-[30px] border border-white/[0.09] px-3 pb-6 pt-3 print:hidden">
          <div className="relative z-10">
            <div className="flex h-11 items-center justify-between gap-3 px-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-primary text-white shadow-[0_4px_10px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.25)]">
                  <span className="relative block h-4 w-4">
                    <span className="absolute top-0 left-1/2 h-full w-[3px] -translate-x-1/2 rounded-full bg-white" />
                    <span className="absolute top-1/2 left-0 h-[3px] w-full -translate-y-1/2 rounded-full bg-white" />
                  </span>
                </span>
                <div className="min-w-0">
                  <p className="truncate font-display text-[13px] font-bold tracking-wide text-white">
                    PharmGo
                  </p>
                  <p className="truncate text-[10px] leading-tight text-white/40">
                    Thermal receipt printer
                  </p>
                </div>
              </div>
              <Link
                href={portalHref(user?.role, "/pos")}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 text-[11px] font-semibold text-white/80 shadow-sm transition-colors hover:border-white/20 hover:text-white"
              >
                <PlusIcon size={12} /> New sale
              </Link>
            </div>

            <div className="relative mt-1 overflow-hidden rounded-[20px] border border-black/70 bg-[#0a0f0c] p-4 shadow-[inset_0_2px_14px_rgba(0,0,0,0.85),inset_0_0_0_1px_rgba(255,255,255,0.03)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(76,175,80,0.055)_0px,rgba(76,175,80,0.055)_1px,transparent_1px,transparent_4px)] opacity-70"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(76,175,80,0.14),transparent_65%)]"
              />

              <div className="relative">
                {error ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-red-300">
                      <XIcon size={16} />
                      <p className="text-sm font-semibold">Receipt unavailable</p>
                    </div>
                    <p className="text-xs leading-relaxed text-white/50">
                      {error}
                    </p>
                  </div>
                ) : !sale ? (
                  <div aria-hidden="true" className="space-y-3">
                    <div className="h-2.5 w-24 animate-pulse rounded-full bg-white/10" />
                    <div className="h-6 w-40 animate-pulse rounded-full bg-white/[0.07]" />
                    <div className="h-2 w-28 animate-pulse rounded-full bg-white/[0.06]" />
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary/90">
                        Receipt #{sale.id}
                      </p>
                      <p className="mt-1 truncate text-[13px] font-medium text-white/85">
                        {itemCount} item{itemCount === 1 ? "" : "s"} ·{" "}
                        {paymentLabel(sale.payment_method)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-white/40">
                        {dateLabel}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] uppercase tracking-[0.16em] text-white/35">
                        Total paid
                      </p>
                      <p className="mt-1 font-display text-xl font-semibold tabular-nums text-white">
                        {formatMoney(sale.grand_total)}
                      </p>
                    </div>
                  </div>
                )}

                {error ? null : (
                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-3">
                    <div className="flex min-w-0 items-center gap-2">
                      {stage === "complete" && sale ? (
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/20 text-primary">
                          <CheckIcon size={12} />
                        </span>
                      ) : (
                        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none" />
                      )}
                      <div role="status" aria-live="polite" className="min-w-0">
                        <p
                          key={statusLabel}
                          className="receipt-status-in truncate text-[11px] font-medium text-white/65"
                        >
                          {statusLabel}
                        </p>
                      </div>
                    </div>
                    {sale ? (
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
                          paid
                            ? "bg-primary/15 text-primary"
                            : "bg-amber-400/15 text-amber-300",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            paid ? "bg-primary" : "bg-amber-300",
                          )}
                        />
                        {paid ? "Paid" : sale.status}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className="relative mx-auto mt-3 h-5 w-[76%] rounded-full border border-black/70 bg-[#0b0b0d] shadow-[inset_0_3px_6px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.06)]">
              <span className="absolute inset-x-4 top-1/2 h-1 -translate-y-1/2 rounded-full bg-black/80" />
              <span
                className={cn(
                  "absolute top-1/2 right-4 h-1.5 w-1.5 -translate-y-1/2 rounded-full",
                  stage === "printing" && sale && !error
                    ? "animate-pulse bg-primary text-primary shadow-[0_0_8px_currentColor]"
                    : stage === "complete" && sale
                      ? "bg-primary text-primary shadow-[0_0_8px_currentColor]"
                      : "bg-white/20 text-white/20",
                )}
              />
            </div>
          </div>
        </div>

        {sale ? (
          <div className="receipt-output relative z-10 -mt-4 w-full overflow-hidden px-4 pb-1 sm:px-6 print:static print:m-0 print:w-auto print:max-w-none print:overflow-visible print:p-0">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 -top-1 z-30 h-2.5 bg-black/55 blur-[5px] print:hidden"
            />
            <div
              key={sale.id}
              className={cn(
                "receipt-feed mx-auto",
                widthMm === 58 ? "max-w-[302px]" : "max-w-[384px]",
              )}
            >
              <article
                aria-label={`Receipt for sale ${sale.id}`}
                className="receipt-paper relative mx-auto w-full rounded-t-[3px] px-6 pt-7 pb-10 font-mono text-[11px] leading-relaxed text-neutral-900 shadow-[0_20px_38px_-20px_rgba(0,0,0,0.85)] sm:text-[12px]"
                style={{ clipPath: receiptClipPath }}
              >
                <header className="text-center">
                  <div className="mx-auto grid h-9 w-9 place-items-center rounded-full border-[2.5px] border-neutral-900">
                    <span className="relative block h-4 w-4">
                      <span className="absolute top-0 left-1/2 h-full w-[3px] -translate-x-1/2 rounded-full bg-neutral-900" />
                      <span className="absolute top-1/2 left-0 h-[3px] w-full -translate-y-1/2 rounded-full bg-neutral-900" />
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-[17px] font-extrabold tracking-[0.06em] text-neutral-900">
                    PHARMGO PHARMACY
                  </h2>
                  <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-neutral-500">
                    Trusted Medicine, Delivered with Care
                  </p>
                </header>

                <div className="mt-4 space-y-0.5 text-center text-[10px] text-neutral-500">
                  <p>
                    Receipt #{sale.id}
                    {sale.control_number
                      ? ` · Control ${sale.control_number}`
                      : ""}
                  </p>
                  <p>{dateLabel}</p>
                  {sale.cashier_name ? <p>Cashier: {sale.cashier_name}</p> : null}
                </div>

                <div className="my-4 border-t border-dashed border-neutral-300" />

                <ul className="space-y-2">
                  {sale.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold leading-snug text-neutral-900">
                          {item.medicine_name ?? "Medicine"}
                        </p>
                        <p className="text-[10px] text-neutral-500">
                          {item.quantity} × {formatMoney(item.price)}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums text-neutral-900">
                        {formatMoney(item.total)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="my-4 border-t border-dashed border-neutral-300" />

                <dl className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <dt className="text-neutral-500">Subtotal</dt>
                    <dd className="tabular-nums">
                      {formatMoney(sale.subtotal)}
                    </dd>
                  </div>
                  {Number(sale.discount) > 0 ? (
                    <div className="flex justify-between">
                      <dt className="text-neutral-500">Discount</dt>
                      <dd className="tabular-nums">
                        -{formatMoney(sale.discount)}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-end justify-between pt-1.5">
                    <dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">
                      Total paid
                    </dt>
                    <dd className="font-display text-xl font-extrabold tabular-nums text-neutral-900">
                      {formatMoney(sale.grand_total)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-neutral-100 px-2.5 py-1.5 text-[10px] font-semibold text-neutral-700">
                  <span>
                    {paymentLabel(sale.payment_method)}
                    {sale.payment_status ? ` · ${sale.payment_status}` : ""}
                  </span>
                  <span className="uppercase tracking-[0.12em]">
                    {sale.status}
                  </span>
                </div>

                <div className="my-4 border-t border-dashed border-neutral-300" />

                <div className="text-center">
                  <p className="text-[11px] text-neutral-500">
                    Thank you — get well soon.
                  </p>
                  <p className="mt-1 font-display text-[11px] font-bold tracking-[0.08em] text-neutral-800">
                    PharmGo Pharmacy
                  </p>
                </div>

                <div className="mt-4 flex flex-col items-center gap-1.5">
                  <div
                    aria-hidden="true"
                    className="h-7 w-40 opacity-80 [background-image:repeating-linear-gradient(90deg,#171717_0,#171717_2px,transparent_2px,transparent_4px,#171717_4px,#171717_5px,transparent_5px,transparent_8px)]"
                  />
                  <p className="text-[9px] tracking-[0.24em] text-neutral-500">
                    {sale.control_number ?? `SALE-${sale.id}`}
                  </p>
                </div>
              </article>
            </div>
          </div>
        ) : null}

        {sale ? (
          <div className="receipt-printer-controls mt-4 space-y-3 print:hidden">
            <div className="flex justify-center">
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
                        ? "h-7 cursor-pointer rounded-full bg-primary px-3 text-xs font-semibold text-white shadow-sm"
                        : "h-7 cursor-pointer rounded-full px-3 text-xs font-medium text-muted transition-colors hover:text-white"
                    }
                  >
                    {mm}mm
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                className="flex-1"
                onClick={() => window.print()}
              >
                <PrinterIcon size={17} /> Print receipt
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={shareWhatsApp}
              >
                <ChatIcon size={17} /> WhatsApp
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function defaultReceiptText(sale: SaleDTO): string {
  const lines = [
    "PHARMGO PHARMACY",
    `Sale #${sale.id}${sale.control_number ? ` — ${sale.control_number}` : ""}`,
    "----------------------------------------",
    ...sale.items.map(
      (item) =>
        `${item.medicine_name ?? "Medicine"} x${item.quantity} — ${formatMoney(item.total)}`,
    ),
    "----------------------------------------",
    `TOTAL: ${formatMoney(sale.grand_total)}`,
    `Payment: ${sale.payment_method}${sale.payment_status ? ` (${sale.payment_status})` : ""}`,
    "Thank you — get well soon.",
  ];
  return lines.join("\n");
}
