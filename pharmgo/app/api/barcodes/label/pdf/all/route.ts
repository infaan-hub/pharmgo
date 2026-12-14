// POST /api/barcodes/label/pdf/all — bulk label PDFs (primary codes +
// unsold pack/unit labels) for the scoped pharmacies catalogue.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { resolvePharmacyScope } from "@/lib/pharmacy-access";
import {
  barcodeLabelPdfResponse,
  renderBarcodeLabelPdf,
  type LabelItem,
} from "@/lib/barcode-label-pdf";
import { withRls } from "@/lib/rls";

const MAX_LABELS = 1000;

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const requested =
      typeof body.pharmacy_id === "string" && /^\d+$/.test(body.pharmacy_id)
        ? BigInt(body.pharmacy_id)
        : null;
    const scope = resolvePharmacyScope(guard.user, requested);
    const pharmacyId = scope.type === "pharmacy" ? scope.pharmacyId : null;
    if (scope.type === "none") {
      return json({ detail: "Not assigned to a pharmacy." }, { status: 400 });
    }

    const medicineIds = Array.isArray(body.medicine_ids)
      ? (body.medicine_ids as unknown[]).filter(
          (v): v is string => typeof v === "string" && /^\d+$/.test(v),
        )
      : null;

    const medicines = await prisma.medicine.findMany({
      where: {
        isActive: true,
        ...(pharmacyId ? { pharmacyId } : {}),
        ...(medicineIds && medicineIds.length > 0
          ? { id: { in: medicineIds.map((v) => BigInt(v)) } }
          : {}),
      },
      select: {
        name: true,
        barcode: true,
        price: true,
        barcodeLabelSize: true,
        pharmacy: { select: { name: true } },
        barcodes: {
          where: { soldAt: null },
          select: {
            barcode: true,
            batchNo: true,
            expiryDate: true,
          },
          orderBy: { createdAt: "asc" },
          take: 200,
        },
      },
      orderBy: { name: "asc" },
      take: 500,
    });

    const items: LabelItem[] = [];
    for (const m of medicines) {
      items.push({
        barcode: m.barcode,
        name: m.pharmacy?.name ? `${m.pharmacy.name} — ${m.name}` : m.name,
        price: String(m.price),
        size: m.barcodeLabelSize,
      });
      for (const b of m.barcodes) {
        if (b.barcode === m.barcode) continue;
        items.push({
          barcode: b.barcode,
          name: m.pharmacy?.name ? `${m.pharmacy.name} — ${m.name}` : m.name,
          price: String(m.price),
          size: m.barcodeLabelSize,
          batchNo: b.batchNo,
          expiryDate: b.expiryDate?.toISOString().slice(0, 10) ?? null,
        });
        if (items.length >= MAX_LABELS) break;
      }
      if (items.length >= MAX_LABELS) break;
    }

    if (items.length === 0) {
      return json({ detail: "No labels to print." }, { status: 400 });
    }

    const pdf = await renderBarcodeLabelPdf(items);
    return barcodeLabelPdfResponse(pdf, "barcode-labels-all.pdf");
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
