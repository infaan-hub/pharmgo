// GET /api/sales/[id]/return  — refund/return state (items, sold labels)
// POST /api/sales/[id]/return — confirm the refund (manager/admin)

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { normalizeRole } from "@/lib/auth/roles";
import {
  CheckoutError,
  confirmSaleRefund,
  getSaleReturnState,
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
    return json(await getSaleReturnState(guard.user, saleId));
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const role = normalizeRole(guard.user.role);
    if (role !== "manager" && role !== "admin") {
      return json(
        { detail: "Only a pharmacy manager or administrator can refund a sale." },
        { status: 403 },
      );
    }
    const { id } = await params;
    const saleId = parseId(id);
    if (!saleId) return json({ detail: "Sale not found." }, { status: 404 });
    return json(await confirmSaleRefund(guard.user, saleId));
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
