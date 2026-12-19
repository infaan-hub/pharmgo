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
import { normalizeGenericName } from "@/lib/generics";
import {
  CatalogError,
  listMedicines,
  medicineDTO,
} from "@/services/catalog";
import { generateUnitBarcodes } from "@/services/barcode.service";
import { parsePharmacyId } from "@/services/pharmacy.service";
import { withRls } from "@/lib/rls";
import { Prisma } from "@prisma/client";

const PIECE_UNITS = new Set(["each", "tablet", "capsule"]);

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
          expired: sp.get("expired") === "true",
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
    const unitOfMeasure =
      typeof body.unit_of_measure === "string" && body.unit_of_measure.trim()
        ? body.unit_of_measure.trim()
        : "each";
    const pieceUnit = PIECE_UNITS.has(unitOfMeasure);
    // Strips may also be sold as loose units; packaging conversion applies
    // only when the client sends packaging fields.
    const stripPackaging =
      unitOfMeasure === "strip" &&
      (body.package_size !== undefined ||
        body.packageSize !== undefined ||
        body.total_packages !== undefined ||
        body.totalPackages !== undefined ||
        body.price_per_piece !== undefined ||
        body.pricePerPiece !== undefined);
    const packagedUnit = pieceUnit || stripPackaging;
    const strength =
      typeof body.strength === "string" && body.strength.trim()
        ? body.strength.trim().slice(0, 120)
        : null;

    const roundMoney = (value: number) => Math.round(value * 100) / 100;
    const costInput = body.cost_price ?? body.costPrice;
    const hasCostInput =
      costInput !== undefined && costInput !== null && costInput !== "";

    let price: number;
    let costPrice: number;
    let quantity: number;
    let packageSize: number | null = null;
    let packagePrice: number | null = null;
    let packageCost: number | null = null;

    if (packagedUnit) {
      const totalPackages = Number(
        body.total_packages ?? body.totalPackages ?? 0,
      );
      if (!Number.isInteger(totalPackages) || totalPackages < 0) {
        return json(
          { detail: "Total packages must be a nonnegative whole number." },
          { status: 400 },
        );
      }
      const piecesPerPackage = Number(
        body.package_size ?? body.packageSize ?? 0,
      );
      if (!Number.isInteger(piecesPerPackage) || piecesPerPackage < 1) {
        return json(
          { detail: "Pieces per package must be a positive whole number." },
          { status: 400 },
        );
      }
      const hasPiecePrice =
        body.price_per_piece !== undefined || body.pricePerPiece !== undefined;
      const pricePerPiece = Number(
        hasPiecePrice
          ? (body.price_per_piece ?? body.pricePerPiece)
          : body.price,
      );
      if (!Number.isFinite(pricePerPiece) || pricePerPiece < 0) {
        return json(
          { detail: "A valid price per piece is required." },
          { status: 400 },
        );
      }
      quantity = totalPackages * piecesPerPackage;
      if (!Number.isSafeInteger(quantity) || quantity > 500_000) {
        return json(
          { detail: "Opening stock is too large (max 500,000 pieces)." },
          { status: 400 },
        );
      }
      price = roundMoney(pricePerPiece);
      packageSize = piecesPerPackage;

      const packagePriceInput = Number(
        body.package_price ??
          body.packagePrice ??
          (hasPiecePrice ? body.price : pricePerPiece * piecesPerPackage),
      );
      packagePrice =
        Number.isFinite(packagePriceInput) && packagePriceInput >= 0
          ? roundMoney(packagePriceInput)
          : roundMoney(price * piecesPerPackage);

      if (hasCostInput) {
        const parsedPackageCost = Number(costInput);
        if (!Number.isFinite(parsedPackageCost) || parsedPackageCost < 0) {
          return json(
            { detail: "A valid package cost price is required." },
            { status: 400 },
          );
        }
        packageCost = roundMoney(parsedPackageCost);
        costPrice = roundMoney(packageCost / piecesPerPackage);
      } else {
        costPrice = roundMoney(price * 0.7);
      }
    } else {
      price = Number(body.price ?? 0);
      if (!Number.isFinite(price) || price < 0) {
        return json({ detail: "A valid price is required." }, { status: 400 });
      }
      price = roundMoney(price);
      costPrice = Number(
        hasCostInput ? costInput : Math.round(price * 0.7 * 100) / 100,
      );
      if (!Number.isFinite(costPrice) || costPrice < 0) {
        return json(
          { detail: "A valid cost price is required." },
          { status: 400 },
        );
      }
      costPrice = roundMoney(costPrice);
      quantity = Number(body.quantity ?? body.stock ?? 0);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 500_000) {
        return json(
          {
            detail:
              "Opening stock must be a whole number between 0 and 500,000 units.",
          },
          { status: 400 },
        );
      }
    }

    const batchNo =
      typeof body.batch_no === "string" && body.batch_no.trim()
        ? body.batch_no.trim().slice(0, 60)
        : null;
    const expiryDate =
      typeof body.expiry_date === "string" && body.expiry_date.trim()
        ? new Date(body.expiry_date)
        : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) {
      return json({ detail: "Invalid expiry date." }, { status: 400 });
    }
    if (quantity > 0 && (!batchNo || !expiryDate)) {
      return json(
        {
          detail:
            "Enter a batch number and expiry date before adding opening stock.",
        },
        { status: 400 },
      );
    }
    if (quantity > 0 && expiryDate && expiryDate.getTime() <= Date.now()) {
      return json(
        { detail: "Expired opening stock cannot be added for sale." },
        { status: 400 },
      );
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
    const [barcodeClash, slug] = await Promise.all([
      prisma.medicine.findUnique({
        where: { barcode },
        select: { id: true },
      }),
      uniqueSlug(name),
    ]);
    if (barcodeClash) {
      return json({ detail: "That barcode is already in use." }, { status: 409 });
    }

    const categoryId =
      typeof body.category_id === "string" && /^\d+$/.test(body.category_id)
        ? BigInt(body.category_id)
        : typeof body.categoryId === "string" && /^\d+$/.test(body.categoryId)
          ? BigInt(body.categoryId)
          : null;

    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.medicine.create({
        data: {
          name,
          slug,
          brand:
            typeof body.brand === "string" && body.brand.trim()
              ? body.brand.trim()
              : null,
          genericName: normalizeGenericName(
            body.generic_name ?? body.genericName,
          ),
          strength,
          unitOfMeasure,
          categoryId,
          pharmacyId,
          price: new Prisma.Decimal(price),
          costPrice: new Prisma.Decimal(costPrice),
          quantity,
          packageSize,
          packagePrice:
            packagePrice != null ? new Prisma.Decimal(packagePrice) : null,
          packageCost:
            packageCost != null ? new Prisma.Decimal(packageCost) : null,
          batchNo,
          expiryDate,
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
        include: {
          category: { select: { id: true, name: true } },
          pharmacy: { select: { name: true } },
        },
      });

      if (quantity > 0) {
        await tx.stockMovement.create({
          data: {
            medicineId: created.id,
            performedById: guard.user.id,
            quantity,
            movementType: "IN",
            notes: "Opening stock received during medicine creation.",
          },
        });

        const unitBarcodes = await generateUnitBarcodes(quantity, tx);
        await tx.medicineBarcode.createMany({
          data: unitBarcodes.map((unitBarcode) => ({
            medicineId: created.id,
            barcode: unitBarcode,
            unitId: created.unitOfMeasure ?? "each",
            isPrimary: false,
            quantityMultiplier: new Prisma.Decimal(1),
            batchNo,
            expiryDate,
          })),
        });
      }
      return created;
    });

    await Promise.all([
      quantity > 0
        ? notifyManagersStockAdded({
            medicineId: row.id,
            medicineName: row.name,
            pharmacyId: row.pharmacyId,
            quantity,
            actorId: guard.user.id,
            actorName: guard.user.fullName || guard.user.username,
          }).catch(() => undefined)
        : Promise.resolve(),
      recordAuditLog({
        actorId: guard.user.id,
        action: "MEDICINE_CREATED",
        entityType: "MEDICINE",
        entityId: row.id.toString(),
        summary: `Medicine "${row.name}" created at ${row.pharmacy?.name ?? "pharmacy"}.`,
      }),
    ]);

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
