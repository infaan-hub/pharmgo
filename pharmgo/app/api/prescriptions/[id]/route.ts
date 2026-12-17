// GET /api/prescriptions/[id]   — one prescription (scan viewer page)
// DELETE /api/prescriptions/[id]

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireManager, requireProductManager } from "@/lib/auth/request";
import {
  deletePrescription,
  getPrescription,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id))
      return json({ detail: "Prescription not found." }, { status: 404 });
    const prescription = await getPrescription(guard.user, BigInt(id));
    return json(prescription);
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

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

export const GET = withRls(handleGET);
export const DELETE = withRls(handleDELETE);
