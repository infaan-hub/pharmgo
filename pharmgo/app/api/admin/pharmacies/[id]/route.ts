// GET/PATCH/DELETE /api/admin/pharmacies/[id] — pharmacy detail (admin).
// Subscription window changes notify the pharmacy's managers/dispensers.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { notifyPharmacyUsers } from "@/lib/notifications";
import {
  deletePharmacy,
  getPharmacy,
  updatePharmacy,
  type PharmacyInput,
} from "@/services/pharmacies";
import { readPharmacyInput } from "@/lib/pharmacy-input";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const pharmacyId = parseId(id);
    if (!pharmacyId) return json({ detail: "Pharmacy not found." }, { status: 404 });
    return json(await getPharmacy(pharmacyId));
  } catch (err) {
    return routeError(err);
  }
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const pharmacyId = parseId(id);
    if (!pharmacyId) return json({ detail: "Pharmacy not found." }, { status: 404 });

    const before = await prisma.pharmacy.findUnique({
      where: { id: pharmacyId },
      select: {
        subscriptionStartAt: true,
        subscriptionEndAt: true,
        subscriptionBonusDays: true,
      },
    });
    if (!before) return json({ detail: "Pharmacy not found." }, { status: 404 });

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const input: PharmacyInput = readPharmacyInput(body);
    const pharmacy = await updatePharmacy(pharmacyId, input);

    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_UPDATED",
      entityType: "PHARMACY",
      entityId: pharmacy.id,
      summary: `Pharmacy "${pharmacy.name}" updated by ${guard.user.fullName || guard.user.username}.`,
    });

    // Notify pharmacy staff when the subscription window changed.
    const windowChanged =
      (input.subscriptionStartAt !== undefined &&
        String(input.subscriptionStartAt) !== String(before.subscriptionStartAt?.toISOString() ?? "")) ||
      (input.subscriptionEndAt !== undefined &&
        String(input.subscriptionEndAt) !== String(before.subscriptionEndAt?.toISOString() ?? "")) ||
      (input.subscriptionBonusDays !== undefined &&
        input.subscriptionBonusDays !== before.subscriptionBonusDays);
    if (windowChanged) {
      await notifyPharmacyUsers(pharmacyId, ["manager", "dispenser"], {
        type: "SUBSCRIPTION_CHANGED",
        severity: "warning",
        title: "Pharmacy subscription updated",
        body: `The subscription window for "${pharmacy.name}" was changed by an administrator.`,
        linkPath: "/profile",
        entityType: "PHARMACY",
        entityId: pharmacy.id,
        dedupeKeyBase: `SUBSCRIPTION_CHANGED:${pharmacy.id}:${Date.now()}`,
      }).catch(() => undefined);
    }

    return json(pharmacy);
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const pharmacyId = parseId(id);
    if (!pharmacyId) return json({ detail: "Pharmacy not found." }, { status: 404 });
    await deletePharmacy(pharmacyId);
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_DELETED",
      entityType: "PHARMACY",
      entityId: pharmacyId.toString(),
      summary: `Pharmacy deleted by ${guard.user.fullName || guard.user.username}.`,
    });
    return json({ detail: "Pharmacy deleted." });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const PATCH = withRls(handlePATCH);
export const DELETE = withRls(handleDELETE);
