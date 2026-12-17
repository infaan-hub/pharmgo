// POST /api/sales/[id]/return/items/[itemId] — return one item to stock

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { normalizeRole } from "@/lib/auth/roles";
import { CheckoutError, returnSaleItem } from "@/services/sales";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const role = normalizeRole(guard.user.role);
    if (role !== "manager" && role !== "admin") {
      return json(
        {
          detail:
            "Only a pharmacy manager or administrator can return items to stock.",
        },
        { status: 403 },
      );
    }
    const { id, itemId } = await params;
    const saleId = parseId(id);
    const saleItemId = parseId(itemId);
    if (!saleId) return json({ detail: "Sale not found." }, { status: 404 });
    if (!saleItemId)
      return json({ detail: "Sale item not found." }, { status: 404 });
    return json(await returnSaleItem(guard.user, saleId, saleItemId));
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
