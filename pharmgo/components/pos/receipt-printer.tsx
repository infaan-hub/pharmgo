"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/ui/brand-logo";
import { portalHref } from "@/lib/auth/roles";
import { Button } from "@/components/ui/button";
import {
  ChatIcon,
  CheckIcon,
  PlusIcon,
  CameraIcon,
  DownloadIcon,
  XIcon,
} from "@/components/ui/icons";
import { formatMoney } from "@/lib/format";
import { formatPackageSummary } from "@/lib/package-quantity";
import { createReceiptPdf } from "@/lib/receipt-pdf";
import { saveBlob } from "@/lib/download";
import { useToast } from "@/components/ui/toast";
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
 * Thermal-printer receipt: a quiet machine shell with a live status screen
 * and a serrated paper receipt that feeds out after checkout. Only the paper
 * is printed.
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
  const toast = useToast();
  const [downloading, setDownloading] = React.useState(false);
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
  const statusLabel = !sale
    ? "Processing your order"
    : stage === "printing"
      ? "Preparing your receipt"
      : "Order complete";

  const shareWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const downloadReceipt = async () => {
    if (!sale) return;
    setDownloading(true);
    try {
      const blob = await createReceiptPdf(sale);
      saveBlob(blob, `pharmgo-receipt-${sale.id}.pdf`);
      toast("Receipt PDF downloaded.");
    } catch {
      toast("Could not create the receipt PDF.", "error");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section
      aria-label={sale ? `Receipt printer for sale ${sale.id}` : "Receipt printer"}
      className="receipt-page relative mx-auto flex w-full max-w-[420px] flex-col items-center print:max-w-none"
    >
      <div className="relative w-full">
        <div className="receipt-machine relative w-full overflow-hidden rounded-3xl border border-white/[0.08] px-3 pt-3 pb-4 print:hidden">
          <div className="flex h-10 items-center justify-between gap-3 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <BrandLogo size={28} />
              <span className="truncate text-xs font-semibold text-white">
                Pharm Platform
              </span>
            </div>
            <Link
              href={portalHref(user?.role, "/pos")}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-white/10 px-2.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <PlusIcon size={12} /> New sale
            </Link>
          </div>

          <div className="mt-2 rounded-2xl border border-black/50 bg-[#111213] p-4 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04),inset_0_2px_10px_rgba(0,0,0,0.55)]">
            {error ? (
              <div className="flex items-start gap-2.5">
                <XIcon size={16} className="mt-0.5 shrink-0 text-red-300" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-red-300">
                    Receipt unavailable
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-white/50">
                    {error}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {sale ? (
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        Receipt #{sale.id}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-white/45">
                        {itemCount} item{itemCount === 1 ? "" : "s"} ·{" "}
                        {paymentLabel(sale.payment_method)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-white/35">
                        {dateLabel}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[11px] text-white/45">Total paid</p>
                      <p className="mt-0.5 text-lg leading-tight font-semibold tabular-nums text-white">
                        {formatMoney(sale.grand_total)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div aria-hidden="true" className="space-y-2.5">
                    <div className="h-3 w-24 animate-pulse rounded bg-white/10" />
                    <div className="h-3 w-36 animate-pulse rounded bg-white/[0.06]" />
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {stage === "complete" && sale ? (
                      <CheckIcon size={15} className="shrink-0 text-primary" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none" />
                    )}
                    <div role="status" aria-live="polite" className="min-w-0">
                      <p
                        key={statusLabel}
                        className="receipt-status-in truncate text-xs text-white/70"
                      >
                        {statusLabel}
                      </p>
                    </div>
                  </div>
                  {sale ? (
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-medium",
                        paid ? "text-primary" : "text-amber-300",
                      )}
                    >
                      {paid ? "Paid" : sale.status}
                    </span>
                  ) : null}
                </div>
              </>
            )}
          </div>

          <div
            aria-hidden="true"
            className="relative mx-auto mt-3 h-1.5 w-full rounded-full bg-black/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.05)]"
          />
        </div>

        {sale ? (
          <div className="receipt-output relative z-10 -mt-4 w-full overflow-hidden px-4 pb-1 sm:px-6 print:static print:m-0 print:w-auto print:max-w-none print:overflow-visible print:p-0">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 -top-1 z-30 h-2.5 bg-black/50 blur-[5px] print:hidden"
            />
            <div
              key={sale.id}
              className={cn(
                "receipt-feed mx-auto",
                "max-w-[384px]",
              )}
            >
              <article
                aria-label={`Receipt for sale ${sale.id}`}
                className="receipt-paper relative mx-auto w-full px-6 pt-6 pb-8 font-mono text-[11px] leading-relaxed text-neutral-900 shadow-[0_16px_30px_-18px_rgba(0,0,0,0.8)] sm:text-[12px]"
                style={{ clipPath: receiptClipPath }}
              >
                <header className="flex flex-col items-center text-center">
                  <BrandLogo size={40} />
                  <p className="mt-1.5 text-[10px] font-semibold tracking-[0.18em] text-neutral-800 uppercase">
                    Pharm Platform
                  </p>
                  <div className="mt-2 space-y-0.5 text-[10px] text-neutral-500">
                    <p>
                      Receipt #{sale.id}
                      {sale.control_number
                        ? ` · Control ${sale.control_number}`
                        : ""}
                    </p>
                    <p>{dateLabel}</p>
                    {sale.cashier_name ? (
                      <p>Cashier: {sale.cashier_name}</p>
                    ) : null}
                  </div>
                </header>

                <div className="my-3.5 border-t border-dashed border-neutral-300" />

                <ul className="space-y-2">
                  {sale.items.map((item) => {
                    const packageSummary = formatPackageSummary(
                      item.quantity,
                      item.package_size,
                      item.unit_of_measure,
                    );
                    return (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium leading-snug text-neutral-900">
                            {item.medicine_name ?? "Medicine"}
                          </p>
                          {packageSummary ? (
                            <p className="text-[10px] font-medium text-neutral-700">
                              = {packageSummary}
                            </p>
                          ) : null}
                          <p className="text-[10px] text-neutral-500">
                            {item.quantity} × {formatMoney(item.price)}
                          </p>
                        </div>
                        <span className="shrink-0 font-medium tabular-nums text-neutral-900">
                          {formatMoney(item.total)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="my-3.5 border-t border-dashed border-neutral-300" />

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
                  <div className="flex items-baseline justify-between pt-1.5">
                    <dt className="font-semibold text-neutral-900">
                      Total paid
                    </dt>
                    <dd className="text-[15px] font-semibold tabular-nums text-neutral-900">
                      {formatMoney(sale.grand_total)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex justify-between gap-3 text-[10px] text-neutral-600">
                  <span>
                    {paymentLabel(sale.payment_method)}
                    {sale.payment_status ? ` · ${sale.payment_status}` : ""}
                  </span>
                  <span className="capitalize">{sale.status}</span>
                </div>

                <div className="mt-3.5 border-t border-dashed border-neutral-300" />

                <p className="text-center text-[10px] text-neutral-500">
                  Thank you — get well soon.
                </p>
              </article>
            </div>
          </div>
        ) : null}

        {sale && stage === "complete" ? (
          <div className="receipt-printer-controls mt-5 space-y-3 print:hidden">
            <div className="flex gap-2">
              <Button
                type="button"
                className="flex-1"
                loading={downloading}
                onClick={() => void downloadReceipt()}
              >
                <DownloadIcon size={16} /> Download receipt
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={shareWhatsApp}
              >
                <ChatIcon size={16} /> WhatsApp
              </Button>
            </div>
            <Link href={portalHref(user?.role, "/pos/camera")} className="block">
              <Button type="button" variant="secondary" className="w-full">
                <CameraIcon size={16} /> POS
              </Button>
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function defaultReceiptText(sale: SaleDTO): string {
  const lines = [
    "PHARM PLATFORM PHARMACY",
    `Receipt #${sale.id}${sale.control_number ? ` · Control ${sale.control_number}` : ""}`,
    "----------------------------------------",
    ...sale.items.map((item) => {
      const packageSummary = formatPackageSummary(
        item.quantity,
        item.package_size,
        item.unit_of_measure,
      );
      return `${item.medicine_name ?? "Medicine"} x${item.quantity}${packageSummary ? ` = ${packageSummary}` : ""} — ${formatMoney(item.total)}`;
    }),
    "----------------------------------------",
    `TOTAL: ${formatMoney(sale.grand_total)}`,
    `Payment: ${sale.payment_method}${sale.payment_status ? ` (${sale.payment_status})` : ""}`,
    "Thank you — get well soon.",
  ];
  return lines.join("\n");
}
