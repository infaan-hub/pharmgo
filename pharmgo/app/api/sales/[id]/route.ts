// GET /api/sales/[id] — sale detail. PATCH — cancel & restock.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { normalizeRole } from "@/lib/auth/roles";
import {
  cancelSale,
  CheckoutError,
  getSaleDetailWithReceipt,
} from "@/services/sales";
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
    const { sale, receipt } = await getSaleDetailWithReceipt(
      guard.user,
      saleId,
    );
    return json({ ...sale, receipt });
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
