import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

/** Render Code 128 label PDFs (30x20 / 40x25 mm cards) via bwip-js PNGs. */

export interface LabelItem {
  barcode: string;
  name: string;
  price?: string | null;
  size?: string | null;
  batchNo?: string | null;
  expiryDate?: string | null;
}

const MM_TO_PT = 72 / 25.4;

function labelPoints(size: string | null | undefined): { w: number; h: number } {
  const [wMm, hMm] = (size === "30x20" ? [30, 20] : [40, 25]) as [number, number];
  return { w: wMm * MM_TO_PT, h: hMm * MM_TO_PT };
}

async function barcodePng(barcode: string): Promise<Uint8Array> {
  const bwipjs = (await import("bwip-js")).default;
  const png = await bwipjs.toBuffer({
    bcid: "code128",
    text: barcode,
    scale: 3,
    height: 10,
    includetext: true,
    textxalign: "center",
  });
  return new Uint8Array(png);
}

export async function renderBarcodeLabelPdf(
  items: LabelItem[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  for (const item of items) {
    const { w, h } = labelPoints(item.size);
    const page = doc.addPage([w, h]);
    const pngBytes = await barcodePng(item.barcode).catch(() => null);

    const margin = 6;
    let y = h - margin - 8;

    page.drawText(item.name.slice(0, 34), {
      x: margin,
      y,
      size: 7,
      font: bold,
      color: rgb(0.1, 0.1, 0.1),
      maxWidth: w - margin * 2,
    });
    y -= 10;

    if (pngBytes) {
      const img = await doc.embedPng(pngBytes);
      const imgW = w - margin * 2;
      const imgH = Math.min(img.height * (imgW / img.width), h - y - 18);
      page.drawImage(img, {
        x: margin,
        y: y - imgH,
        width: imgW,
        height: imgH,
      });
      y -= imgH + 4;
    } else {
      page.drawText(item.barcode, {
        x: margin,
        y,
        size: 8,
        font: bold,
        color: rgb(0, 0, 0),
      });
      y -= 10;
    }

    const meta = [
      item.price ? `TZS ${Number(item.price).toLocaleString("en-US")}` : null,
      item.batchNo ? `Batch ${item.batchNo}` : null,
      item.expiryDate ? `Exp ${item.expiryDate}` : null,
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (meta) {
      page.drawText(meta.slice(0, 44), {
        x: margin,
        y: Math.max(y - 6, 4),
        size: 6,
        font,
        color: rgb(0.3, 0.3, 0.3),
        maxWidth: w - margin * 2,
      });
    }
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
