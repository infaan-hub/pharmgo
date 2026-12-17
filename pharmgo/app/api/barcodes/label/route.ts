// GET /api/barcodes/label/?barcode=&name=&price=&size= — single label PDF.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManagerForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import {
  canAccessMedicine,
  resolvePharmacyScope,
} from "@/lib/pharmacy-access";
import {
  barcodeLabelPdfResponse,
  labelLogoFromImage,
  renderBarcodeLabelPdf,
} from "@/lib/barcode-label-pdf";
import { normalizeBarcode } from "@/lib/barcodes";
import { withRls } from "@/lib/rls";

const pharmacyBrandSelect = {
  id: true,
  name: true,
  location: true,
  imageData: true,
  imageContentType: true,
} as const;

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManagerForMedia(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const barcode = normalizeBarcode(sp.get("barcode") ?? "");
    if (!barcode) {
      return json({ detail: "A barcode is required." }, { status: 400 });
    }

    const rawPharmacy = sp.get("pharmacy_id") ?? "";
    const requestedPharmacy = /^\d+$/.test(rawPharmacy)
      ? BigInt(rawPharmacy)
      : null;
    const scope = resolvePharmacyScope(guard.user, requestedPharmacy);

    // Resolve the medicine/label so partial query strings still inherit the
    // real name, price, label size, batch, expiry, and pharmacy branding.
    const medicine = await prisma.medicine.findFirst({
      where: {
        OR: [{ barcode }, { barcodes: { some: { barcode } } }],
      },
      select: {
        name: true,
        price: true,
        barcodeLabelSize: true,
        batchNo: true,
        expiryDate: true,
        pharmacyId: true,
        pharmacy: { select: pharmacyBrandSelect },
        barcodes: {
          where: { soldAt: null },
          select: { barcode: true, batchNo: true, expiryDate: true },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
      },
    });
    if (medicine && !canAccessMedicine(guard.user, medicine.pharmacyId)) {
      return json({ detail: "Medicine not found." }, { status: 404 });
    }

    const scopePharmacy =
      scope.type === "pharmacy"
        ? await prisma.pharmacy.findUnique({
            where: { id: scope.pharmacyId },
            select: pharmacyBrandSelect,
          })
        : null;
    const brand = scopePharmacy ?? medicine?.pharmacy ?? null;
    const labelMatch =
      medicine?.barcodes.find((b) => b.barcode === barcode) ?? null;
    const earliestUnsoldExpiry =
      medicine?.barcodes.find((b) => b.expiryDate)?.expiryDate ?? null;

    const expiryFromQuery = sp.get("expiry_date")?.trim() ?? "";
    const fallbackExpiry =
      labelMatch?.expiryDate ?? medicine?.expiryDate ?? earliestUnsoldExpiry;
    const expiryDate =
      expiryFromQuery || fallbackExpiry?.toISOString().slice(0, 10) || null;

    const pdf = await renderBarcodeLabelPdf([
      {
        barcode,
        name: sp.get("name")?.trim() || medicine?.name || "Medicine",
        price: sp.get("price") ?? (medicine ? String(medicine.price) : null),
        size: sp.get("size") || medicine?.barcodeLabelSize || null,
        batchNo:
          sp.get("batch_no")?.trim() ||
          labelMatch?.batchNo ||
          medicine?.batchNo ||
          null,
        expiryDate,
        pharmacyId: brand?.id.toString() ?? null,
        pharmacyName: brand?.name ?? null,
        pharmacyLocation: brand?.location ?? null,
        pharmacyLogo: brand
          ? labelLogoFromImage(brand.imageData)
          : null,
      },
    ]);
    return barcodeLabelPdfResponse(pdf, `label-${barcode}.pdf`);
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
