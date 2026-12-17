import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument,
  StandardFonts,
  appendBezierCurve,
  clip,
  closePath,
  endPath,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { formatMoney } from "@/lib/format";

/**
 * Render pharmacy-branded Code 128 label PDFs (30x20 / 40x25 mm cards).
 *
 * Layout follows the 40x25 mm reference label: a small circular pharmacy
 * logo badge + pharmacy name/location at the top, product name + price row,
 * a large full-width barcode, and the human-readable code with the expiry
 * date underneath. The 30x20 mm layout scales the same design to fit.
 */

export interface LabelLogo {
  data: Uint8Array;
  contentType?: string | null;
}

export interface LabelItem {
  barcode: string;
  name: string;
  price?: string | null;
  size?: string | null;
  batchNo?: string | null;
  expiryDate?: string | null;
  pharmacyId?: string | null;
  pharmacyName?: string | null;
  pharmacyLocation?: string | null;
  pharmacyLogo?: LabelLogo | null;
}

const MM_TO_PT = 72 / 25.4;
const REFERENCE_WIDTH_PT = 40 * MM_TO_PT;
const CIRCLE_KAPPA = 0.5522847498307936;

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function isJpeg(bytes: Uint8Array): boolean {
  return (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

/** Build a PDF-embeddable logo from stored pharmacy image bytes (PNG/JPEG).
 *  WebP/GIF and other unsupported uploads return null so the caller can fall
 *  back to the Pharm Platform logo. */
export function labelLogoFromImage(
  data: Uint8Array | Buffer | null | undefined,
): LabelLogo | null {
  if (!data || data.length === 0) return null;
  const bytes = Uint8Array.from(data);
  if (isPng(bytes)) {
    return { data: bytes, contentType: "image/png" };
  }
  if (isJpeg(bytes)) {
    return { data: bytes, contentType: "image/jpeg" };
  }
  return null;
}

let fallbackLogoPromise: Promise<LabelLogo | null> | null = null;

function fallbackLogo(): Promise<LabelLogo | null> {
  if (!fallbackLogoPromise) {
    fallbackLogoPromise = readFile(
      path.join(process.cwd(), "public", "pharm-platform-logo-circle.png"),
    )
      .then((buffer) => labelLogoFromImage(buffer))
      .catch(() => null);
  }
  return fallbackLogoPromise;
}

function labelPoints(size: string | null | undefined): { w: number; h: number } {
  const [wMm, hMm] = (size === "30x20" ? [30, 20] : [40, 25]) as [number, number];
  return { w: wMm * MM_TO_PT, h: hMm * MM_TO_PT };
}

function pdfSafe(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E\u00b7]/g, "");
}

function fitText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string {
  if (!text) return "";
  if (maxWidth <= 0) return "";
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}...`;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${text.slice(0, Math.max(0, low)).trimEnd()}...`;
}

function expiryIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso?.[1]) return iso[1];
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

async function barcodePng(barcode: string): Promise<Uint8Array> {
  const bwipjs = (await import("bwip-js")).default;
  const png = await bwipjs.toBuffer({
    bcid: "code128",
    text: barcode,
    scale: 4,
    height: 12.4,
    includetext: false,
  });
  return new Uint8Array(png);
}

function clipCircle(page: PDFPage, cx: number, cy: number, radius: number): void {
  const k = radius * CIRCLE_KAPPA;
  page.pushOperators(
    pushGraphicsState(),
    moveTo(cx, cy + radius),
    appendBezierCurve(cx + k, cy + radius, cx + radius, cy + k, cx + radius, cy),
    appendBezierCurve(cx + radius, cy - k, cx + k, cy - radius, cx, cy - radius),
    appendBezierCurve(cx - k, cy - radius, cx - radius, cy - k, cx - radius, cy),
    appendBezierCurve(cx - radius, cy + k, cx - k, cy + radius, cx, cy + radius),
    closePath(),
    clip(),
    endPath(),
  );
}

export async function renderBarcodeLabelPdf(
  items: LabelItem[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("PharmGo barcode labels");
  doc.setProducer("PharmGo");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const courier = await doc.embedFont(StandardFonts.Courier);

  const defaultLogo = await fallbackLogo();
  const embeddedLogos = new Map<string, PDFImage | null>();
  const embeddedBarcodes = new Map<string, PDFImage | null>();

  async function resolveLogo(item: LabelItem): Promise<PDFImage | null> {
    const key = item.pharmacyId ?? item.pharmacyName ?? "__default";
    if (embeddedLogos.has(key)) return embeddedLogos.get(key) ?? null;

    const candidates = [item.pharmacyLogo, defaultLogo].filter(
      (logo): logo is LabelLogo => Boolean(logo),
    );
    let image: PDFImage | null = null;
    for (const candidate of candidates) {
      try {
        if (isPng(candidate.data)) image = await doc.embedPng(candidate.data);
        else if (isJpeg(candidate.data)) image = await doc.embedJpg(candidate.data);
        if (image) break;
      } catch {
        image = null;
      }
    }
    embeddedLogos.set(key, image);
    return image;
  }

  async function resolveBarcode(code: string): Promise<PDFImage | null> {
    if (embeddedBarcodes.has(code)) return embeddedBarcodes.get(code) ?? null;
    let image: PDFImage | null = null;
    try {
      image = await doc.embedPng(await barcodePng(code));
    } catch {
      image = null;
    }
    embeddedBarcodes.set(code, image);
    return image;
  }

  const ink = rgb(0.11, 0.11, 0.12);
  const muted = rgb(0.61, 0.64, 0.69);
  const badgeFill = rgb(0.93, 0.976, 0.933);
  const badgeBorder = rgb(0.88, 0.89, 0.9);

  for (const item of items) {
    const { w, h } = labelPoints(item.size);
    const page = doc.addPage([w, h]);
    const u = w / REFERENCE_WIDTH_PT;
    const margin = 1.6 * MM_TO_PT * u;
    const maxWidth = w - margin * 2;

    // Circular pharmacy logo badge (top-left, matching the reference layout).
    const badgeDiameter = 3.2 * MM_TO_PT * u;
    const badgeRadius = badgeDiameter / 2;
    const badgeCx = margin + badgeRadius;
    const badgeCy = h - 0.9 * MM_TO_PT * u - badgeRadius;
    page.drawCircle({
      x: badgeCx,
      y: badgeCy,
      size: badgeRadius,
      color: badgeFill,
      borderColor: badgeBorder,
      borderWidth: 0.5 * u,
    });

    const logo = await resolveLogo(item);
    if (logo) {
      const clipRadius = Math.max(0.5, badgeRadius - 0.15 * u);
      clipCircle(page, badgeCx, badgeCy, clipRadius);
      const box = badgeDiameter;
      const scale = Math.max(box / logo.width, box / logo.height);
      const drawW = logo.width * scale;
      const drawH = logo.height * scale;
      page.drawImage(logo, {
        x: badgeCx - drawW / 2,
        y: badgeCy - drawH / 2,
        width: drawW,
        height: drawH,
      });
      page.pushOperators(popGraphicsState());
      page.drawCircle({
        x: badgeCx,
        y: badgeCy,
        size: badgeRadius,
        borderColor: badgeBorder,
        borderWidth: 0.5 * u,
      });
    }

    // Pharmacy name + location.
    const brandX = 5.6 * MM_TO_PT * u;
    const brandMaxWidth = w - margin - brandX;
    const nameSize = 5 * u;
    const pharmacyName = pdfSafe(item.pharmacyName?.trim() || "Pharm Platform");
    page.drawText(fitText(pharmacyName, bold, nameSize, brandMaxWidth), {
      x: brandX,
      y: h - 7.937 * u,
      size: nameSize,
      font: bold,
      color: ink,
    });
    const location = pdfSafe(item.pharmacyLocation?.trim() || "");
    if (location) {
      const locationSize = 3.4 * u;
      page.drawText(fitText(location, font, locationSize, brandMaxWidth), {
        x: brandX,
        y: h - 12.756 * u,
        size: locationSize,
        font,
        color: muted,
      });
    }

    // Product name + price row.
    const rowBaseline = h - 7 * MM_TO_PT * u;
    const priceValue = item.price === null || item.price === undefined || item.price === ""
      ? null
      : Number(item.price);
    const priceText =
      priceValue !== null && Number.isFinite(priceValue)
        ? pdfSafe(formatMoney(priceValue))
        : "";
    const priceSize = 5.2 * u;
    const priceWidth = priceText
      ? bold.widthOfTextAtSize(priceText, priceSize)
      : 0;
    if (priceText) {
      page.drawText(priceText, {
        x: w - margin - priceWidth,
        y: rowBaseline,
        size: priceSize,
        font: bold,
        color: ink,
      });
    }
    const productName = pdfSafe(item.name?.trim() || "Medicine");
    const productSize = 4.8 * u;
    const productMaxWidth =
      maxWidth - (priceText ? priceWidth + 4 * u : 0);
    page.drawText(
      fitText(productName, bold, productSize, productMaxWidth),
      {
        x: margin,
        y: rowBaseline,
        size: productSize,
        font: bold,
        color: ink,
      },
    );

    // Large full-width barcode.
    const expiryBaseline = 2.4 * u;
    const codeBaseline = expiryBaseline + 4.4 * u;
    const barcodeBottom = codeBaseline + 3.8 * u;
    const barcodeTop = rowBaseline - 4 * u;
    const barcodeHeight = Math.max(8 * u, barcodeTop - barcodeBottom);
    const barcodeImage = await resolveBarcode(item.barcode);
    if (barcodeImage) {
      page.drawImage(barcodeImage, {
        x: margin,
        y: barcodeBottom,
        width: maxWidth,
        height: barcodeHeight,
      });
    } else {
      page.drawText(pdfSafe(item.barcode), {
        x: margin,
        y: barcodeBottom + barcodeHeight / 2,
        size: 6 * u,
        font: bold,
        color: ink,
        maxWidth,
      });
    }

    // Human-readable code below the barcode.
    const codeText = pdfSafe(item.barcode);
    let codeSize = 3.7 * u;
    while (
      codeSize > 1.6 * u &&
      courier.widthOfTextAtSize(codeText, codeSize) > maxWidth
    ) {
      codeSize -= 0.1 * u;
    }
    const codeWidth = courier.widthOfTextAtSize(codeText, codeSize);
    page.drawText(codeText, {
      x: (w - codeWidth) / 2,
      y: codeBaseline,
      size: codeSize,
      font: courier,
      color: ink,
    });

    // Small expiry line underneath.
    const expiry = expiryIso(item.expiryDate);
    const expiryParts = [expiry ? `EXP ${expiry}` : "No expiry date"];
    const batch = pdfSafe(item.batchNo?.trim().toUpperCase() || "");
    if (batch) expiryParts.push(`BATCH ${batch}`);
    const expiryText = expiryParts.join("  ·  ");
    let expirySize = 3 * u;
    while (
      expirySize > 1.5 * u &&
      font.widthOfTextAtSize(expiryText, expirySize) > maxWidth
    ) {
      expirySize -= 0.1 * u;
    }
    const expiryWidth = font.widthOfTextAtSize(expiryText, expirySize);
    page.drawText(expiryText, {
      x: (w - expiryWidth) / 2,
      y: expiryBaseline,
      size: expirySize,
      font,
      color: muted,
    });
  }

  return doc.save();
}

export function barcodeLabelPdfResponse(pdf: Uint8Array, filename = "barcode-labels.pdf") {
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
