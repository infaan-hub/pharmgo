// GET /api/sales/[id] — sale detail. PATCH — cancel & restock.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { normalizeRole } from "@/lib/auth/roles";
import {
  cancelSale,
  CheckoutError,
  getSaleDetail,
} from "@/services/sales";
import { generateReceipt } from "@/lib/receipt";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const saleId = parseId(id);
    if (!saleId) return json({ detail: "Sale not found." }, { status: 404 });
    const detail = await getSaleDetail(guard.user, saleId);

    // Receipt for the receipt page / share actions.
    const saleFull = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: {
          include: {
            medicine: {
              select: {
                name: true,
                unitOfMeasure: true,
                packageSize: true,
              },
            },
          },
        },
      },
    });
    const receipt = saleFull?.controlNumber
      ? generateReceipt({
          saleId: saleFull.id.toString(),
          controlNumber: saleFull.controlNumber,
          customerFullName: saleFull.customerFullName,
          customerEmail: saleFull.customerEmail,
          items: saleFull.items.map((i) => ({
            productId: i.medicineId.toString(),
            productName: i.medicine.name,
            price: Number(i.price),
            quantity: i.quantity,
            lineTotal: Number(i.total),
            unitOfMeasure: i.medicine.unitOfMeasure,
            packageSize: i.medicine.packageSize,
          })),
          subtotal: Number(saleFull.totalAmount),
          discount: Number(saleFull.discount),
          grandTotal: Number(saleFull.finalAmount),
          paymentMethod: saleFull.paymentMethod,
          paymentStatus: "confirmed",
          createdAt: saleFull.createdAt,
        })
      : null;

    return json({ ...detail, receipt });
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const role = normalizeRole(guard.user.role);
    if (role !== "manager" && role !== "admin") {
      return json(
        { detail: "Only a pharmacy manager or administrator can cancel a sale." },
        { status: 403 },
      );
    }
    const { id } = await params;
    const saleId = parseId(id);
    if (!saleId) return json({ detail: "Sale not found." }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const status =
      typeof body?.status === "string" ? body.status.trim() : "";
    if (status !== "cancelled") {
      return json(
        { detail: "Only cancellation is supported here. Use status=cancelled." },
        { status: 400 },
      );
    }
    return json(await cancelSale(guard.user, saleId));
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const PATCH = withRls(handlePATCH);
