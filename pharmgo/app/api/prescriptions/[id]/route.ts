// DELETE /api/prescriptions/[id]

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireManager } from "@/lib/auth/request";
import {
  deletePrescription,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id))
      return json({ detail: "Prescription not found." }, { status: 404 });
    const result = await deletePrescription(guard.user, BigInt(id));
    return json({
      detail: result.deleted
        ? "Prescription permanently deleted."
        : "Prescription already deleted.",
    });
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const DELETE = withRls(handleDELETE);
