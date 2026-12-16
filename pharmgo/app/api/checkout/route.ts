// POST /api/checkout — atomic, idempotent POS sale (server-priced).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import {
  BarcodeSaleError,
  CheckoutError,
  checkoutSale,
} from "@/services/sales";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    const idempotencyKey =
      typeof body.idempotencyKey === "string"
        ? body.idempotencyKey.trim().slice(0, 80)
        : request.headers.get("x-idempotency-key")?.trim().slice(0, 80) || null;

    const items = Array.isArray(body.items)
      ? (body.items as Array<Record<string, unknown>>).map((i) => ({
          medicineId: String(i.medicineId ?? i.medicine_id ?? i.productId ?? ""),
          quantity: Number(i.quantity ?? 1),
        }))
      : undefined;
    const barcodes = Array.isArray(body.barcodes)
      ? (body.barcodes as unknown[])
          .map((v) => {
            if (typeof v === "string") return { barcode: v };
            if (v && typeof v === "object") {
              const row = v as Record<string, unknown>;
              const code =
                typeof row.barcode === "string"
                  ? row.barcode
                  : typeof row.code === "string"
                    ? row.code
                    : "";
              if (!code) return null;
              const qty = Number(row.quantity ?? row.quantityMultiplier);
              return {
                barcode: code,
                quantity:
                  Number.isFinite(qty) && qty > 0 ? qty : undefined,
              };
            }
            return null;
          })
          .filter(
            (v): v is { barcode: string; quantity?: number } => v !== null,
          )
      : undefined;

    const result = await checkoutSale(guard.user, {
      items,
      barcodes,
      idempotencyKey,
      customerFullName:
        typeof body.customerFullName === "string"
          ? body.customerFullName
          : typeof body.customer_full_name === "string"
            ? body.customer_full_name
            : undefined,
      customerEmail:
        typeof body.customerEmail === "string"
          ? body.customerEmail
          : typeof body.customer_email === "string"
            ? body.customer_email
            : undefined,
      customerPhone:
        typeof body.customerPhone === "string"
          ? body.customerPhone
          : typeof body.customer_phone === "string"
            ? body.customer_phone
            : undefined,
      customerAddress:
        typeof body.customerAddress === "string"
          ? body.customerAddress
          : typeof body.customer_address === "string"
            ? body.customer_address
            : undefined,
      paymentMethod:
        typeof body.paymentMethod === "string"
          ? body.paymentMethod
          : typeof body.payment_method === "string"
            ? body.payment_method
            : undefined,
      discount:
        typeof body.discount === "number" ? body.discount : undefined,
      prescriptionId:
        typeof body.prescriptionId === "string"
          ? body.prescriptionId
          : typeof body.prescription_id === "string"
            ? body.prescription_id
            : null,
    });

    return json({ ...result, detail: "Sale completed." });
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    if (err instanceof BarcodeSaleError)
      return json(
        { detail: err.message },
        { status: err.code === "sold" || err.code === "unavailable" ? 409 : err.code === "not_found" || err.code === "inactive" ? 404 : 400 },
      );
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
