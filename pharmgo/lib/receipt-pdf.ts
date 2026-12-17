import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatBusinessDateTime, formatMoney } from "@/lib/format";
import type { SaleDTO } from "@/types/api";

const MM_TO_PT = 72 / 25.4;
const PAGE_WIDTH = 80 * MM_TO_PT;
const MARGIN = 16;
const LINE_HEIGHT = 12;

function pdfSafe(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "?");
}

function wrap(text: string, maxLength = 43): string[] {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (`${line} ${word}`.length <= maxLength) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function createReceiptPdf(sale: SaleDTO): Promise<Blob> {
  const logoResponse = await fetch("/pharm-platform-logo.png");
  if (!logoResponse.ok) {
    throw new Error("Could not load the Pharm Platform logo for the receipt.");
  }
  const logoBytes = await logoResponse.arrayBuffer();
  const entries: Array<{ text: string; bold?: boolean; size?: number }> = [
    { text: `Receipt #${sale.id}`, bold: true },
    ...(sale.control_number ? [{ text: `Control ${sale.control_number}` }] : []),
    { text: formatBusinessDateTime(sale.created_at) },
    ...(sale.cashier_name ? [{ text: `Cashier: ${sale.cashier_name}` }] : []),
    { text: "-------------------------------------------" },
  ];

  for (const item of sale.items) {
    entries.push(...wrap(item.medicine_name ?? "Medicine").map((text) => ({ text })));
    entries.push({
      text: `  ${item.quantity} x ${formatMoney(item.price)} = ${formatMoney(item.total)}`,
    });
  }

  entries.push(
    { text: "-------------------------------------------" },
    { text: `Subtotal: ${formatMoney(sale.subtotal)}` },
    ...(Number(sale.discount) > 0
      ? [{ text: `Discount: -${formatMoney(sale.discount)}` }]
      : []),
    { text: `TOTAL PAID: ${formatMoney(sale.grand_total)}`, bold: true, size: 10 },
    { text: `Payment: ${sale.payment_method}${sale.payment_status ? ` (${sale.payment_status})` : ""}` },
    { text: `Status: ${sale.status}` },
    { text: "Thank you - get well soon.", size: 8 },
  );

  const document = await PDFDocument.create();
  document.setTitle(`PharmGo receipt ${sale.id}`);
  document.setSubject("Pharmacy sale receipt");
  const logo = await document.embedPng(logoBytes);
  const logoWidth = 112;
  const logoHeight = logoWidth * (logo.height / logo.width);
  const pageHeight = MARGIN * 2 + logoHeight + 8 + entries.length * LINE_HEIGHT;
  const page = document.addPage([PAGE_WIDTH, pageHeight]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  page.drawImage(logo, {
    x: (PAGE_WIDTH - logoWidth) / 2,
    y: pageHeight - MARGIN - logoHeight,
    width: logoWidth,
    height: logoHeight,
  });

  entries.forEach((entry, index) => {
    page.drawText(pdfSafe(entry.text), {
      x: MARGIN,
      y:
        pageHeight -
        MARGIN -
        logoHeight -
        8 -
        (index + 1) * LINE_HEIGHT,
      size: entry.size ?? 8,
      font: entry.bold ? bold : regular,
      color: rgb(0.1, 0.1, 0.1),
      maxWidth: PAGE_WIDTH - MARGIN * 2,
    });
  });

  const bytes = await document.save();
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: "application/pdf" });
}
