import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  labelLogoFromImage,
  renderBarcodeLabelPdf,
  type LabelItem,
} from "@/lib/barcode-label-pdf";

const MM_TO_PT = 72 / 25.4;

function item(overrides: Partial<LabelItem> = {}): LabelItem {
  return {
    barcode: "900000000003",
    name: "Paracetamol 500mg",
    price: "4500",
    size: "40x25",
    batchNo: "B-001",
    expiryDate: "2027-08-31",
    pharmacyId: "1",
    pharmacyName: "PharmGo Pharmacy - Stone Town",
    pharmacyLocation: "Stone Town, Zanzibar",
    ...overrides,
  };
}

describe("barcode label PDF", () => {
  it("renders 40x25 and 30x20 pages at their physical label sizes", async () => {
    const pdf = await renderBarcodeLabelPdf([
      item({ size: "40x25" }),
      item({ size: "30x20", barcode: "900000000004" }),
      item({ size: "40x25", barcode: "900000000005" }),
    ]);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(3);
    const large = doc.getPage(0).getSize();
    expect(large.width).toBeCloseTo(40 * MM_TO_PT, 1);
    expect(large.height).toBeCloseTo(25 * MM_TO_PT, 1);
    const small = doc.getPage(1).getSize();
    expect(small.width).toBeCloseTo(30 * MM_TO_PT, 1);
    expect(small.height).toBeCloseTo(20 * MM_TO_PT, 1);
    const defaulted = doc.getPage(2).getSize();
    expect(defaulted.width).toBeCloseTo(40 * MM_TO_PT, 1);
    expect(defaulted.height).toBeCloseTo(25 * MM_TO_PT, 1);
  });

  it("embeds a barcode image and the pharmacy logo on the label", async () => {
    const logo = await readFile(
      path.join(process.cwd(), "public", "pharm-platform-logo-circle.png"),
    );
    const pdf = await renderBarcodeLabelPdf([
      item({ pharmacyLogo: { data: logo, contentType: "image/png" } }),
    ]);
    const raw = Buffer.from(pdf).toString("latin1");
    const imageCount = raw.match(/\/Subtype \/Image/g)?.length ?? 0;
    expect(imageCount).toBeGreaterThanOrEqual(2);
  });

  it("falls back gracefully when expiry/batch/logo are missing or invalid", async () => {
    const pdf = await renderBarcodeLabelPdf([
      item({
        expiryDate: null,
        batchNo: null,
        pharmacyName: null,
        pharmacyLocation: null,
        pharmacyLogo: {
          data: new Uint8Array([1, 2, 3]),
          contentType: "image/png",
        },
      }),
    ]);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    const raw = Buffer.from(pdf).toString("latin1");
    // Still embeds the barcode plus the fallback platform logo.
    expect(raw.match(/\/Subtype \/Image/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("supports every pharmacy brand template in one multi-page PDF", async () => {
    const logo = await readFile(
      path.join(process.cwd(), "public", "pharm-platform-logo-circle.png"),
    );
    const pdf = await renderBarcodeLabelPdf([
      item({
        pharmacyId: "1",
        pharmacyName: "Alpha Pharmacy",
        pharmacyLogo: { data: logo, contentType: "image/png" },
      }),
      item({
        barcode: "900000000006",
        pharmacyId: "2",
        pharmacyName: "Beta Pharmacy",
        pharmacyLogo: { data: logo, contentType: "image/png" },
      }),
    ]);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(2);
  });

  it("only accepts PNG and JPEG logo bytes", () => {
    const png = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
    ]);
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0]);
    expect(labelLogoFromImage(png)?.contentType).toBe("image/png");
    expect(labelLogoFromImage(jpg)?.contentType).toBe("image/jpeg");
    expect(labelLogoFromImage(Uint8Array.from([1, 2, 3]))).toBeNull();
    expect(labelLogoFromImage(null)).toBeNull();
  });
});
