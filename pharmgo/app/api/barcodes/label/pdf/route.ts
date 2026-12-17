// GET /api/barcodes/label/pdf/?medicine_id= — primary label PDF for a medicine.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManagerForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { canAccessMedicine } from "@/lib/pharmacy-access";
import {
  barcodeLabelPdfResponse,
  labelLogoFromImage,
  renderBarcodeLabelPdf,
} from "@/lib/barcode-label-pdf";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManagerForMedia(request);
    if (!guard.ok) return guard.response;
    const raw = request.nextUrl.searchParams.get("medicine_id") ?? "";
    if (!/^\d+$/.test(raw)) {
      return json({ detail: "A valid medicine_id is required." }, { status: 400 });
    }
    const medicine = await prisma.medicine.findUnique({
      where: { id: BigInt(raw) },
      select: {
        name: true,
        barcode: true,
        price: true,
        barcodeLabelSize: true,
        batchNo: true,
        expiryDate: true,
        pharmacyId: true,
        pharmacy: {
          select: {
            id: true,
            name: true,
            location: true,
            imageData: true,
            imageContentType: true,
          },
        },
        barcodes: {
          where: { soldAt: null },
          select: { expiryDate: true },
          orderBy: { expiryDate: "asc" },
          take: 1,
        },
      },
    });
    if (!medicine || !canAccessMedicine(guard.user, medicine.pharmacyId)) {
      return json({ detail: "Medicine not found." }, { status: 404 });
    }
    const expiryDate = (
      medicine.expiryDate ??
      medicine.barcodes[0]?.expiryDate ??
      null
    )
      ?.toISOString()
      .slice(0, 10);
    const pdf = await renderBarcodeLabelPdf([
      {
        barcode: medicine.barcode,
        name: medicine.name,
        price: String(medicine.price),
        size: medicine.barcodeLabelSize,
        batchNo: medicine.batchNo,
        expiryDate: expiryDate ?? null,
        pharmacyId: medicine.pharmacy?.id.toString() ?? null,
        pharmacyName: medicine.pharmacy?.name ?? null,
        pharmacyLocation: medicine.pharmacy?.location ?? null,
        pharmacyLogo: medicine.pharmacy
          ? labelLogoFromImage(medicine.pharmacy.imageData)
          : null,
      },
    ]);
    return barcodeLabelPdfResponse(pdf, `label-${medicine.barcode}.pdf`);
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
