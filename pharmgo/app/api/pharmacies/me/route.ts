// GET/PATCH /api/pharmacies/me — the signed-in staff member's own pharmacy.
// Managers (Pharmacist-in-Charge) may edit contact details + photo;
// the pharmacy name stays admin-only.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireStaff } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { notifyAdmins } from "@/lib/notifications";
import { serializePharmacy } from "@/services/pharmacy.service";
import { normalizeRole } from "@/lib/auth/roles";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    if (!guard.user.pharmacyId) {
      return json(
        { detail: "This account is not assigned to a pharmacy." },
        { status: 404 },
      );
    }
    const row = await prisma.pharmacy.findUnique({
      where: { id: guard.user.pharmacyId },
    });
    if (!row) return json({ detail: "Pharmacy not found." }, { status: 404 });
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

async function handlePATCH(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    if (normalizeRole(guard.user.role) !== "manager") {
      return json(
        { detail: "Only the pharmacy manager can update pharmacy details." },
        { status: 403 },
      );
    }
    if (!guard.user.pharmacyId) {
      return json(
        { detail: "This account is not assigned to a pharmacy." },
        { status: 404 },
      );
    }
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const row = await prisma.pharmacy.update({
      where: { id: guard.user.pharmacyId },
      data: {
        ...(typeof body.phone === "string" ? { phone: body.phone.trim() } : {}),
        ...(typeof body.location === "string"
          ? { location: body.location.trim() }
          : {}),
      },
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "PHARMACY_DETAILS_UPDATED",
      entityType: "PHARMACY",
      entityId: row.id.toString(),
      summary: `Pharmacy details updated by ${guard.user.fullName || guard.user.username}.`,
    });
    await notifyAdmins({
      type: "PHARMACY_DETAILS_UPDATED",
      severity: "info",
      title: "Pharmacy details updated",
      body: `"${row.name}" contact details were updated by ${guard.user.fullName || guard.user.username}.`,
      linkPath: `/pharmacies/${row.id.toString()}`,
      entityType: "PHARMACY",
      entityId: row.id.toString(),
    }).catch(() => undefined);
    return json(serializePharmacy(row));
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const PATCH = withRls(handlePATCH);
