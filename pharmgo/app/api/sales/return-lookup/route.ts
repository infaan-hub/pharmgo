// GET /api/sales/return-lookup?control_number=… — find a sale for the
// returns desk by its receipt control number.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { CheckoutError, lookupSaleForReturn } from "@/services/sales";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const control =
      request.nextUrl.searchParams.get("control_number")?.trim() ?? "";
    return json(await lookupSaleForReturn(guard.user, control));
  } catch (err) {
    if (err instanceof CheckoutError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
