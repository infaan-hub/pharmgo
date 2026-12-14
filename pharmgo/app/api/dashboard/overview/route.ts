// GET /api/dashboard/overview/?range=today|week|month|year&pharmacy_id=

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorer } from "@/lib/auth/request";
import { getDashboardOverview } from "@/lib/dashboard";
import { isDashboardRange } from "@/lib/dashboard-range";
import { deleteExpiredNotifications, sweepOverduePendingPayments } from "@/lib/notifications";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireExplorer(request);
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
    await deleteExpiredNotifications().catch(() => undefined);
    await sweepOverduePendingPayments(guard.user).catch(() => undefined);
    return json(await getDashboardOverview(guard.user, rangeRaw, pharmacyId));
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
