// GET /api/stock/movements — movement ledger.
// POST /api/stock/movements — receive (IN) / issue (OUT) by barcode.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import {
  requireInventory,
  requireStaff,
} from "@/lib/auth/request";
import {
  StockError,
  adjustStockByBarcode,
  listMovements,
} from "@/services/stock";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    return json(
      await listMovements(
        guard.user,
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          type: sp.get("type") ?? undefined,
          medicine_id: sp.get("medicine_id") ?? undefined,
          performed_by_id: sp.get("performed_by_id") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
          search: sp.get("search") ?? undefined,
          date_from: sp.get("date_from") ?? undefined,
          date_to: sp.get("date_to") ?? undefined,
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
    const guard = await requireInventory(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const barcode = typeof body?.barcode === "string" ? body.barcode.trim() : "";
    const type = typeof body?.type === "string" ? body.type.trim().toUpperCase() : "";
    if (!barcode) return json({ detail: "A barcode is required." }, { status: 400 });
    if (type !== "IN" && type !== "OUT") {
      return json({ detail: "type must be IN or OUT." }, { status: 400 });
    }
    const result = await adjustStockByBarcode(guard.user, {
      barcode,
      type,
      quantity: typeof body?.quantity === "number" ? body.quantity : undefined,
      notes: typeof body?.notes === "string" ? body.notes : undefined,
    });
    return json(result, { status: 201 });
  } catch (err) {
    if (err instanceof StockError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
