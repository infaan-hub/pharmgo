// GET /api/barcodes/label/?barcode=&name=&price=&size= — single label PDF.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import {
  barcodeLabelPdfResponse,
  renderBarcodeLabelPdf,
} from "@/lib/barcode-label-pdf";
import { normalizeBarcode } from "@/lib/barcodes";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const barcode = normalizeBarcode(sp.get("barcode") ?? "");
    if (!barcode) {
      return json({ detail: "A barcode is required." }, { status: 400 });
    }
    const pdf = await renderBarcodeLabelPdf([
      {
        barcode,
        name: sp.get("name") ?? "Medicine",
        price: sp.get("price"),
        size: sp.get("size"),
        batchNo: sp.get("batch_no"),
        expiryDate: sp.get("expiry_date"),
      },
    ]);
    return barcodeLabelPdfResponse(pdf, `label-${barcode}.pdf`);
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
