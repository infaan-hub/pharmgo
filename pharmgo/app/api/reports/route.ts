// GET /api/reports/?range=today|week|month|year — Z-Report & profit analytics.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireManager } from "@/lib/auth/request";
import { isDashboardRange } from "@/lib/dashboard-range";
import { getReports } from "@/services/reports";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireManager(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const rangeRaw = sp.get("range") ?? "today";
    if (!isDashboardRange(rangeRaw)) {
      return json(
        { detail: 'range must be one of "today", "week", "month", or "year".' },
        { status: 400 },
      );
    }
    const pharmacyId =
      sp.get("pharmacy_id") && /^\d+$/.test(sp.get("pharmacy_id")!)
        ? BigInt(sp.get("pharmacy_id")!)
        : null;
    return json(await getReports(guard.user, rangeRaw, pharmacyId));
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
