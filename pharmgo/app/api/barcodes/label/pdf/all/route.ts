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
  labelLogoFromImage,
  renderBarcodeLabelPdf,
  type LabelItem,
  type LabelLogo,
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
        batchNo: true,
        expiryDate: true,
        pharmacy: {
          select: {
            id: true,
            name: true,
            location: true,
          },
        },
        barcodes: {
          where: { soldAt: null },
          select: {
            barcode: true,
            batchNo: true,
            expiryDate: true,
          },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
          take: 200,
        },
      },
      orderBy: { name: "asc" },
      take: 500,
    });

    // Load each pharmacy's logo bytes once instead of per medicine.
    const pharmacyIds = Array.from(
      new Set(
        medicines
          .map((m) => m.pharmacy?.id)
          .filter((id): id is bigint => typeof id === "bigint"),
      ),
    );
    const logos = new Map<string, LabelLogo | null>();
    if (pharmacyIds.length > 0) {
      const pharmacies = await prisma.pharmacy.findMany({
        where: { id: { in: pharmacyIds } },
        select: { id: true, imageData: true },
      });
      for (const pharmacy of pharmacies) {
        logos.set(
          pharmacy.id.toString(),
          labelLogoFromImage(pharmacy.imageData),
        );
      }
    }

    const items: LabelItem[] = [];
    for (const m of medicines) {
      const pharmacyKey = m.pharmacy?.id.toString() ?? null;
      const pharmacyFields = {
        pharmacyId: pharmacyKey,
        pharmacyName: m.pharmacy?.name ?? null,
        pharmacyLocation: m.pharmacy?.location ?? null,
        pharmacyLogo: pharmacyKey ? logos.get(pharmacyKey) ?? null : null,
      };
      const earliestUnsoldExpiry =
        m.barcodes.find((b) => b.expiryDate)?.expiryDate ?? null;
      const medicineExpiry = (m.expiryDate ?? earliestUnsoldExpiry)
        ?.toISOString()
        .slice(0, 10) ?? null;
      items.push({
        barcode: m.barcode,
        name: m.name,
        price: String(m.price),
        size: m.barcodeLabelSize,
        batchNo: m.batchNo,
        expiryDate: medicineExpiry,
        ...pharmacyFields,
      });
      for (const b of m.barcodes) {
        if (b.barcode === m.barcode) continue;
        items.push({
          barcode: b.barcode,
          name: m.name,
          price: String(m.price),
          size: m.barcodeLabelSize,
          batchNo: b.batchNo ?? m.batchNo,
          expiryDate:
            b.expiryDate?.toISOString().slice(0, 10) ?? medicineExpiry,
          ...pharmacyFields,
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
