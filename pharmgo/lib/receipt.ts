import { formatMoney } from "@/lib/format";
import { formatPackageSummary } from "@/lib/package-quantity";
import { BUSINESS_TIME_ZONE } from "@/lib/timezone";

export interface ReceiptItem {
  productId: string;
  productName: string;
  price: number;
  quantity: number;
  lineTotal: number;
  unitOfMeasure?: string | null;
  packageSize?: number | null;
}

export interface ReceiptInput {
  saleId: string;
  controlNumber: string;
  customerFullName?: string;
  customerEmail?: string;
  pharmacyName?: string | null;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
  createdAt: Date;
}

/** Plain-text thermal receipt (58mm-friendly), shared by email/WhatsApp. */
export function generateReceipt(input: ReceiptInput): string {
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(input.createdAt);

  const lines: string[] = [];
  lines.push("PHARM PLATFORM PHARMACY");
  if (input.pharmacyName) lines.push(input.pharmacyName);
  lines.push("Trusted Medicine, Delivered with Care");
  lines.push("----------------------------------------");
  lines.push(`Sale #${input.saleId}   ${when}`);
  lines.push(`Control: ${input.controlNumber}`);
  if (input.customerFullName) {
    lines.push(`Customer: ${input.customerFullName}`);
  }
  lines.push("----------------------------------------");
  for (const item of input.items) {
    lines.push(`${item.productName} x${item.quantity}`);
    const packageSummary = formatPackageSummary(
      item.quantity,
      item.packageSize,
      item.unitOfMeasure,
    );
    if (packageSummary) lines.push(`  = ${packageSummary}`);
    lines.push(
      `  ${formatMoney(item.price)} x ${item.quantity} = ${formatMoney(item.lineTotal)}`,
    );
  }
  lines.push("----------------------------------------");
  lines.push(`Subtotal:        ${formatMoney(input.subtotal)}`);
  if (input.discount > 0) {
    lines.push(`Discount:       -${formatMoney(input.discount)}`);
  }
  lines.push(`TOTAL:           ${formatMoney(input.grandTotal)}`);
  lines.push(
    `Payment: ${input.paymentMethod} (${input.paymentStatus})`,
  );
  lines.push("----------------------------------------");
  lines.push("Thank you — get well soon.");
  lines.push("Pharm Platform Pharmacy");
  return lines.join("\n");
}
