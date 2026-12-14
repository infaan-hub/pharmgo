// PATCH /api/prescriptions/[id]/approve — pharmacist approval (manager/admin).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import {
  approvePrescription,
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
    const linked = body.linked_medicine_ids ?? body.linkedMedicines;
    const row = await approvePrescription(
      guard.user,
      BigInt(id),
      typeof body.pharmacist_notes === "string"
        ? body.pharmacist_notes
        : typeof body.pharmacistNotes === "string"
          ? body.pharmacistNotes
          : "",
      Array.isArray(linked) ? linked.map(String) : undefined,
    );
    return json(row);
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const PATCH = withRls(handlePATCH);
