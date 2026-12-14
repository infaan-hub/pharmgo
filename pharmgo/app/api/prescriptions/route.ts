// GET/POST /api/prescriptions — pharmacy-scoped prescription queue.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { decodeBase64Image } from "@/lib/media";
import {
  createPrescription,
  listPrescriptions,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    return json(
      await listPrescriptions(
        guard.user,
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          status: sp.get("status") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
        },
        request.nextUrl.origin,
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const decoded = decodeBase64Image(body.image);
    const linkedRaw = body.linked_medicine_ids ?? body.linkedMedicines ?? body.linked_medicines;
    const row = await createPrescription(guard.user, {
      image: typeof body.image === "string" ? body.image : null,
      file: typeof body.file === "string" ? body.file : null,
      imageData: decoded?.data ?? null,
      imageName: decoded?.name ?? "",
      imageContentType: decoded?.contentType ?? "",
      patientName:
        typeof body.patient_name === "string" ? body.patient_name : undefined,
      patientPhone:
        typeof body.patient_phone === "string" ? body.patient_phone : undefined,
      linkedMedicineIds: Array.isArray(linkedRaw)
        ? linkedRaw.map(String)
        : undefined,
    });
    return json(row, { status: 201 });
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
