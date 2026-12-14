// GET/POST /api/admin/pharmacies — pharmacy registry (admin).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { recordAuditLog } from "@/lib/audit";
import {
  createPharmacy,
  listPharmacies,
} from "@/services/pharmacies";
import { readPharmacyInput } from "@/lib/pharmacy-input";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    return json(await listPharmacies());
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const pharmacy = await createPharmacy(readPharmacyInput(body));
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_CREATED",
      entityType: "PHARMACY",
      entityId: pharmacy.id,
      summary: `Pharmacy "${pharmacy.name}" created by ${guard.user.fullName || guard.user.username}.`,
    });
    return json(pharmacy, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
