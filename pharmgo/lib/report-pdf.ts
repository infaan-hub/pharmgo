// Printable Z-Report & profit document as a PDF (pdf-lib).
//
// Pure module: takes the /api/reports payload and returns the PDF bytes, so
// the Reports page can download it for whichever range is selected.

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { formatBusinessDate, formatBusinessDateTime, formatMoney } from "@/lib/format";
import type { ReportsResponse } from "@/types/api";

export interface ReportPdfOptions {
  /** "Today (Z-Report)", "This week", … */
  rangeLabel: string;
  /** Pharmacy name, or "All pharmacies". */
  pharmacyLabel: string;
}

const PAGE_W = 595.28; // A4 portrait
const PAGE_H = 841.89;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_SPACE = 36;

const INK = rgb(0.07, 0.07, 0.08);
const MUTED = rgb(0.38, 0.4, 0.43);
const RULE = rgb(0.82, 0.84, 0.86);
const ACCENT = rgb(0.12, 0.35, 0.4);
const SOFT = rgb(0.94, 0.96, 0.97);

/** Standard fonts are WinAnsi; drop characters they cannot encode. */
function safe(text: string): string {
  return text
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/→/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

export async function buildReportPdf(
  report: ReportsResponse,
  options: ReportPdfOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pages: PDFPage[] = [];
  let y = 0;

  const currentPage = (): PDFPage => pages[pages.length - 1]!;

  const newPage = () => {
    pages.push(doc.addPage([PAGE_W, PAGE_H]));
    y = PAGE_H - MARGIN;
  };

  const ensure = (space: number) => {
    if (y - space < MARGIN + FOOTER_SPACE) newPage();
  };

  const draw = (
    text: string,
    opts: {
      x?: number;
      size?: number;
      font?: PDFFont;
      color?: ReturnType<typeof rgb>;
      align?: "left" | "right";
    } = {},
  ) => {
    const size = opts.size ?? 10;
    const font = opts.font ?? regular;
    const value = safe(text);
    let x = opts.x ?? MARGIN;
    if (opts.align === "right") {
      x = (opts.x ?? MARGIN + CONTENT_W) - font.widthOfTextAtSize(value, size);
    }
    currentPage().drawText(value, {
      x,
      y,
      size,
      font,
      color: opts.color ?? INK,
    });
  };

  const fit = (text: string, font: PDFFont, size: number, maxWidth: number) => {
    let value = safe(text);
    if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
    while (value.length > 1 && font.widthOfTextAtSize(`${value}...`, size) > maxWidth) {
      value = value.slice(0, -1);
    }
    return `${value}...`;
  };

  const advance = (dy: number) => {
    y -= dy;
  };

  const rule = (gap = 8, color = RULE) => {
    ensure(gap);
    currentPage().drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_W - MARGIN, y },
      thickness: 0.7,
      color,
    });
    advance(gap);
  };

  const section = (title: string) => {
    ensure(40);
    advance(10);
    draw(title.toUpperCase(), { size: 9, font: bold, color: ACCENT });
    advance(6);
    rule(6, ACCENT);
    advance(6);
  };

  const row = (
    cells: Array<{ text: string; width: number; right?: boolean; bold?: boolean; muted?: boolean }>,
  ) => {
    ensure(16);
    const size = 9;
    let x = MARGIN;
    for (const cell of cells) {
      const font = cell.bold ? bold : regular;
      draw(fit(cell.text, font, size, cell.width - 8), {
        x: cell.right ? x + cell.width - 4 : x,
        size,
        font,
        color: cell.muted ? MUTED : INK,
        align: cell.right ? "right" : "left",
      });
      x += cell.width;
    }
    advance(14);
  };

  // ---- Masthead -----------------------------------------------------------
  newPage();
  draw("PHARMGO", { size: 9, font: bold, color: ACCENT });
  advance(14);
  draw("Z-Report & Profit Report", { size: 20, font: bold });
  advance(20);
  draw(options.pharmacyLabel, { size: 11, font: bold });
  advance(13);
  draw(options.rangeLabel, { size: 10, color: MUTED });
  advance(12);
  draw(
    `Period: ${formatBusinessDate(report.period.start)} - ${formatBusinessDate(report.period.end)}`,
    { size: 8.5, color: MUTED },
  );
  advance(10);
  draw(`Generated: ${formatBusinessDateTime(new Date())} (Africa/Dar_es_Salaam)`, {
    size: 8.5,
    color: MUTED,
  });
  advance(12);
  rule(8, ACCENT);

  // ---- Summary ------------------------------------------------------------
  const z = report.z_report;
  const metrics: Array<[string, string]> = [
    ["Gross revenue", formatMoney(z.revenue)],
    ["Gross profit", formatMoney(z.gross_profit)],
    ["Gross margin", `${z.gross_margin_pct}%`],
    ["Sales", String(z.sales_count)],
    ["Units sold", String(z.units_sold)],
    ["Discounts given", formatMoney(z.discounts_given)],
    ["Average basket", formatMoney(z.average_basket)],
  ];
  section("Summary");
  const cellW = CONTENT_W / 2;
  for (let i = 0; i < metrics.length; i += 2) {
    ensure(30);
    for (let c = 0; c < 2; c++) {
      const m = metrics[i + c];
      if (!m) continue;
      const x = MARGIN + c * cellW;
      currentPage().drawRectangle({
        x,
        y: y - 18,
        width: cellW - 4,
        height: 24,
        color: SOFT,
      });
      currentPage().drawText(safe(m[0].toUpperCase()), {
        x: x + 6,
        y: y + 1,
        size: 7,
        font: bold,
        color: MUTED,
      });
      currentPage().drawText(safe(m[1]), {
        x: x + 6,
        y: y - 12,
        size: 11,
        font: bold,
        color: INK,
      });
    }
    advance(28);
  }

  // ---- Payment methods ----------------------------------------------------
  section("Payment methods");
  if (z.payment_methods.length === 0) {
    draw("No confirmed payments in this period.", { size: 9, color: MUTED });
    advance(12);
  } else {
    for (const pm of z.payment_methods) {
      row([
        { text: pm.method.replace(/_/g, " "), width: CONTENT_W * 0.5 },
        { text: `${pm.sales} sale(s)`, width: CONTENT_W * 0.25, muted: true },
        { text: formatMoney(pm.revenue), width: CONTENT_W * 0.25, right: true, bold: true },
      ]);
    }
  }

  // ---- Cashier activity ---------------------------------------------------
  section("Cashier activity");
  if (report.cashier_activity.length === 0) {
    draw("No sales in this period.", { size: 9, color: MUTED });
    advance(12);
  } else {
    row([
      { text: "Cashier", width: CONTENT_W * 0.5, bold: true },
      { text: "Role", width: CONTENT_W * 0.2, bold: true },
      { text: "Sales", width: CONTENT_W * 0.12, bold: true, right: true },
      { text: "Revenue", width: CONTENT_W * 0.18, bold: true, right: true },
    ]);
    for (const c of report.cashier_activity) {
      row([
        { text: c.name, width: CONTENT_W * 0.5 },
        { text: c.role, width: CONTENT_W * 0.2, muted: true },
        { text: String(c.sales_count), width: CONTENT_W * 0.12, right: true },
        { text: formatMoney(c.revenue), width: CONTENT_W * 0.18, right: true, bold: true },
      ]);
    }
  }

  // ---- Medicine profitability --------------------------------------------
  section("Medicine profitability");
  const profitItems = report.profitability.items.slice(0, 10);
  if (profitItems.length === 0) {
    draw("No margin data for this period.", { size: 9, color: MUTED });
    advance(12);
  } else {
    row([
      { text: "Medicine", width: CONTENT_W * 0.5, bold: true },
      { text: "Sold", width: CONTENT_W * 0.14, bold: true, right: true },
      { text: "Margin", width: CONTENT_W * 0.16, bold: true, right: true },
      { text: "Profit", width: CONTENT_W * 0.2, bold: true, right: true },
    ]);
    for (const p of profitItems) {
      row([
        { text: p.medicine_name, width: CONTENT_W * 0.5 },
        { text: String(p.quantity), width: CONTENT_W * 0.14, right: true },
        { text: `${p.margin_pct}%`, width: CONTENT_W * 0.16, right: true },
        { text: formatMoney(p.profit), width: CONTENT_W * 0.2, right: true, bold: true },
      ]);
    }
  }

  // ---- Dead stock ---------------------------------------------------------
  if (report.dead_stock) {
    const dead = report.dead_stock;
    section(`Dead stock (${dead.threshold_days}+ days unsold)`);
    draw(
      `${dead.totals.count} medicine(s) · ${dead.totals.units} unit(s) · ${formatMoney(dead.totals.stock_value)} tied up`,
      { size: 9, color: MUTED },
    );
    advance(14);
    if (dead.items.length > 0) {
      row([
        { text: "Medicine", width: CONTENT_W * 0.46, bold: true },
        { text: "Stock", width: CONTENT_W * 0.12, bold: true, right: true },
        { text: "Value", width: CONTENT_W * 0.2, bold: true, right: true },
        { text: "Last sold", width: CONTENT_W * 0.22, bold: true, right: true },
      ]);
      for (const d of dead.items.slice(0, 15)) {
        row([
          { text: d.medicine_name, width: CONTENT_W * 0.46 },
          { text: String(d.stock), width: CONTENT_W * 0.12, right: true },
          { text: formatMoney(d.stock_value), width: CONTENT_W * 0.2, right: true },
          {
            text: d.last_sold_at ? formatBusinessDate(d.last_sold_at) : "Never",
            width: CONTENT_W * 0.22,
            right: true,
            muted: true,
          },
        ]);
      }
      if (dead.items.length > 15) {
        draw(`…and ${dead.items.length - 15} more in the Reports page.`, {
          size: 8,
          color: MUTED,
        });
        advance(12);
      }
    }
  }

  // ---- Footers ------------------------------------------------------------
  pages.forEach((p, idx) => {
    const label = fit(
      `PharmGo · ${options.pharmacyLabel} · ${options.rangeLabel}`,
      regular,
      7.5,
      CONTENT_W - 80,
    );
    p.drawText(safe(label), {
      x: MARGIN,
      y: MARGIN - 18,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
    const pageLabel = `Page ${idx + 1} of ${pages.length}`;
    p.drawText(pageLabel, {
      x: PAGE_W - MARGIN - regular.widthOfTextAtSize(pageLabel, 7.5),
      y: MARGIN - 18,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
  });

  return doc.save();
}

/** Build the report PDF and hand it to the browser as a download. */
export async function downloadReportPdf(
  report: ReportsResponse,
  options: ReportPdfOptions,
  filename: string,
): Promise<void> {
  const bytes = await buildReportPdf(report, options);
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
