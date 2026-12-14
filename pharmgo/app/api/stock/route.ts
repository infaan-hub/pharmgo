// GET /api/stock — stock levels (pharmacy-scoped).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireStaff } from "@/lib/auth/request";
import { listStock } from "@/services/stock";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    return json(
      await listStock(
        guard.user,
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
          search: sp.get("search") ?? undefined,
          low_only: sp.get("low_only") ?? undefined,
        },
        request.nextUrl.origin,
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
