// GET/POST /api/medicines — catalogue (pharmacy-scoped).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorer, requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { notifyManagersStockAdded } from "@/lib/notifications";
import {
  isPharmacyStaffRole,
  resolvePharmacyScope,
} from "@/lib/pharmacy-access";
import { isValidCode128, normalizeBarcode } from "@/lib/barcodes";
import {
  CatalogError,
  listMedicines,
  medicineDTO,
} from "@/services/catalog";
import {
  ensureUnsoldUnitBarcodes,
  generateUnitBarcodes,
} from "@/services/barcode.service";
import { parsePharmacyId } from "@/services/pharmacy.service";
import { withRls } from "@/lib/rls";
import { Prisma } from "@prisma/client";

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `medicine-${Date.now()}`
  );
}

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  for (let n = 2; n < 100; n++) {
    const clash = await prisma.medicine.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!clash) return candidate;
    candidate = `${base}-${n}`;
  }
  return `${base}-${Date.now()}`;
}

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireExplorer(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    return json(
      await listMedicines(
        guard.user,
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          category: sp.get("category") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
          requires_prescription: sp.get("requires_prescription") ?? undefined,
          search: sp.get("search") ?? undefined,
          ordering: sp.get("ordering") ?? undefined,
          includeInactive: sp.get("include_inactive") === "true",
        },
        request.nextUrl.origin,
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return json({ detail: "Medicine name is required." }, { status: 400 });
    const price = Number(body.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
      return json({ detail: "A valid price is required." }, { status: 400 });
    }
    const costPrice = Number(
      body.cost_price ?? body.costPrice ?? Math.round(price * 0.7 * 100) / 100,
    );
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      return json({ detail: "A valid cost price is required." }, { status: 400 });
    }
    const quantity = Number(body.quantity ?? body.stock ?? 0);
    if (!Number.isInteger(quantity) || quantity < 0) {
      return json({ detail: "Quantity must be a nonnegative whole number." }, { status: 400 });
    }

    // Pharmacy assignment: staff always own pharmacy; admins must supply one.
    let pharmacyId: bigint | null = null;
    if (isPharmacyStaffRole(guard.user.role)) {
      pharmacyId = guard.user.pharmacyId;
      if (!pharmacyId) {
        return json(
          { detail: "Pharmacy staff must be assigned to a pharmacy to add medicines." },
          { status: 400 },
        );
      }
    } else {
      const parsed = parsePharmacyId(body.pharmacy_id ?? body.pharmacyId);
      if (parsed === undefined || parsed === null) {
        return json(
          { detail: "Select a pharmacy for this medicine." },
          { status: 400 },
        );
      }
      pharmacyId = parsed;
    }

    let barcode = normalizeBarcode(
      typeof body.barcode === "string" ? body.barcode : "",
    );
    if (!barcode) {
      try {
        const [generated] = await generateUnitBarcodes(1);
        barcode = generated ?? "";
      } catch {
        barcode = "";
      }
      if (!barcode) barcode = `MED-${Date.now().toString(36).toUpperCase()}`;
    }
    if (!isValidCode128(barcode)) {
      return json(
        { detail: "Barcode must be printable Code 128 text (max 80 characters)." },
        { status: 400 },
      );
    }
    const barcodeClash = await prisma.medicine.findUnique({
      where: { barcode },
      select: { id: true },
    });
    if (barcodeClash) {
      return json({ detail: "That barcode is already in use." }, { status: 409 });
    }

    const categoryId =
      typeof body.category_id === "string" && /^\d+$/.test(body.category_id)
        ? BigInt(body.category_id)
        : typeof body.categoryId === "string" && /^\d+$/.test(body.categoryId)
          ? BigInt(body.categoryId)
          : null;

    const slug = await uniqueSlug(name);
    const row = await prisma.medicine.create({
      data: {
        name,
        slug,
        sku:
          typeof body.sku === "string" && body.sku.trim()
            ? body.sku.trim()
            : null,
        brand:
          typeof body.brand === "string" && body.brand.trim()
            ? body.brand.trim()
            : null,
        unitOfMeasure:
          typeof body.unit_of_measure === "string" && body.unit_of_measure.trim()
            ? body.unit_of_measure.trim()
            : "each",
        categoryId,
        pharmacyId,
        price: new Prisma.Decimal(price),
        costPrice: new Prisma.Decimal(costPrice),
        quantity,
        barcode,
        barcodeLabelSize:
          body.barcode_label_size === "30x20" ? "30x20" : "40x25",
        requiresPrescription: body.requires_prescription === true,
        dosageOptions:
          body.dosage_options && typeof body.dosage_options === "object"
            ? (body.dosage_options as Prisma.InputJsonValue)
            : {},
        description:
          typeof body.description === "string" ? body.description.trim() : "",
        image: typeof body.image === "string" ? body.image : null,
      },
      include: { category: true, pharmacy: true },
    });

    if (quantity > 0) {
      await ensureUnsoldUnitBarcodes(row.id).catch(() => undefined);
      await notifyManagersStockAdded({
        medicineId: row.id,
        medicineName: row.name,
        pharmacyId: row.pharmacyId,
        quantity,
        actorId: guard.user.id,
        actorName: guard.user.fullName || guard.user.username,
      }).catch(() => undefined);
    }

    await recordAuditLog({
      actorId: guard.user.id,
      action: "MEDICINE_CREATED",
      entityType: "MEDICINE",
      entityId: row.id.toString(),
      summary: `Medicine "${row.name}" created at ${row.pharmacy?.name ?? "pharmacy"}.`,
    });

    void resolvePharmacyScope;
    return json(medicineDTO(row), { status: 201 });
  } catch (err) {
    if (err instanceof CatalogError) {
      return json({ detail: err.message }, { status: err.status });
    }
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
