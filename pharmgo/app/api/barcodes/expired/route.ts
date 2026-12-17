// GET /api/barcodes/expired — unsold, expired single-unit labels.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { resolvePharmacyScope } from "@/lib/pharmacy-access";
import { pageEnvelope, parsePagination } from "@/lib/pagination";
import { withRls } from "@/lib/rls";
import type { Prisma } from "@prisma/client";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;

    const searchParams = request.nextUrl.searchParams;
    const rawPharmacyId = searchParams.get("pharmacy_id");
    const requestedPharmacyId =
      rawPharmacyId && /^\d+$/.test(rawPharmacyId)
        ? BigInt(rawPharmacyId)
        : null;
    const scope = resolvePharmacyScope(guard.user, requestedPharmacyId);
    if (scope.type === "none") {
      return json({ detail: "Not assigned to a pharmacy." }, { status: 400 });
    }

    const search = searchParams.get("search")?.trim();
    const where: Prisma.MedicineBarcodeWhereInput = {
      soldAt: null,
      isPrimary: false,
      quantityMultiplier: 1,
      expiryDate: { lte: new Date() },
      ...(scope.type === "pharmacy"
        ? { medicine: { pharmacyId: scope.pharmacyId } }
        : {}),
    };
    if (search) {
      where.OR = [
        { barcode: { contains: search, mode: "insensitive" } },
        { batchNo: { contains: search, mode: "insensitive" } },
        { medicine: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    const pagination = parsePagination({
      page: searchParams.get("page") ?? undefined,
      page_size: searchParams.get("page_size") ?? undefined,
    });
    const [count, rows] = await Promise.all([
      prisma.medicineBarcode.count({ where }),
      prisma.medicineBarcode.findMany({
        where,
        select: {
          id: true,
          barcode: true,
          unitId: true,
          batchNo: true,
          expiryDate: true,
          createdAt: true,
          medicine: {
            select: {
              id: true,
              name: true,
              barcode: true,
              pharmacyId: true,
              pharmacy: { select: { name: true } },
            },
          },
        },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        skip: pagination.skip,
        take: pagination.pageSize,
      }),
    ]);

    return json(
      pageEnvelope(
        rows.map((row) => ({
          id: row.id,
          barcode: row.barcode,
          unit_id: row.unitId,
          batch_no: row.batchNo,
          expiry_date: row.expiryDate?.toISOString() ?? null,
          created_at: row.createdAt.toISOString(),
          medicine_id: row.medicine.id.toString(),
          medicine_name: row.medicine.name,
          medicine_barcode: row.medicine.barcode,
          pharmacy_id: row.medicine.pharmacyId?.toString() ?? null,
          pharmacy_name: row.medicine.pharmacy?.name ?? null,
        })),
        count,
        pagination,
        request.nextUrl.origin,
        "/api/barcodes/expired",
        {
          search: search || undefined,
          pharmacy_id:
            scope.type === "pharmacy"
              ? scope.pharmacyId.toString()
              : rawPharmacyId || undefined,
        },
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
