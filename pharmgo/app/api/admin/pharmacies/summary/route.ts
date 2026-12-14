// GET /api/admin/pharmacies/summary — cross-pharmacy dashboard summary.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { pharmaciesSummary } from "@/services/pharmacies";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    return json(await pharmaciesSummary());
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
