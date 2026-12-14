// PATCH /api/prescriptions/[id]/reject — pharmacist rejection (manager/admin).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import {
  rejectPrescription,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id))
      return json({ detail: "Prescription not found." }, { status: 404 });
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const row = await rejectPrescription(
      guard.user,
      BigInt(id),
      typeof body.pharmacist_notes === "string"
        ? body.pharmacist_notes
        : typeof body.pharmacistNotes === "string"
          ? body.pharmacistNotes
          : "",
    );
    return json(row);
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const PATCH = withRls(handlePATCH);
