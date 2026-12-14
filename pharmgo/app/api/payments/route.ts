// GET /api/payments — payment reconciliation queue (pharmacy-scoped).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { listPayments } from "@/services/payments";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    return json(
      await listPayments(
        guard.user,
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          status: sp.get("status") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
        },
        request.nextUrl.origin,
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
