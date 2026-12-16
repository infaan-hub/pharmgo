// POST /api/prescriptions/capture — POS prescription capture (photo or
// agreed written statement), linked to the Rx medicines in the scanned cart.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { decodeBase64Image } from "@/lib/media";
import {
  capturePosPrescription,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    const linkedRaw =
      body.linked_medicine_ids ?? body.linkedMedicines ?? body.linked_medicines;
    const linkedMedicineIds = Array.isArray(linkedRaw)
      ? linkedRaw.map(String)
      : [];

    const imageRaw = typeof body.image === "string" ? body.image.trim() : "";
    const decoded = imageRaw ? decodeBase64Image(imageRaw) : null;
    if (imageRaw && !decoded) {
      return json(
        { detail: "The prescription image is invalid or larger than 5 MB." },
        { status: 400 },
      );
    }

    const row = await capturePosPrescription(guard.user, {
      linkedMedicineIds,
      imageData: decoded?.data ?? null,
      imageName: decoded?.name ?? "",
      imageContentType: decoded?.contentType ?? "",
      statement: typeof body.statement === "string" ? body.statement : "",
      agreed: body.agreed === true,
    });
    return json(row, { status: 201 });
  } catch (err) {
    if (err instanceof PrescriptionError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
