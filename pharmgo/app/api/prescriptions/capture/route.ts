// POST /api/prescriptions/capture — POS prescription capture (photo or
// agreed written statement), linked to the Rx medicines in the scanned cart.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import {
  decodeBase64Image,
  MediaError,
  optimizeUploadedImage,
  parseUploadedImageFile,
} from "@/lib/media";
import { PRESCRIPTION_IMAGE_MAX_DIMENSION } from "@/lib/image-optimize";
import {
  capturePosPrescription,
  PrescriptionError,
} from "@/services/prescriptions";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const isMultipart = request.headers
      .get("content-type")
      ?.includes("multipart/form-data");
    let body: Record<string, unknown> | null;
    let imageData: Uint8Array | null = null;
    let imageName = "";
    let imageContentType = "";
    let linkedMedicineIds: string[] = [];

    if (isMultipart) {
      const form = await request.formData().catch(() => null);
      if (!form) throw new MediaError("Expected a multipart form upload.");
      const image = await parseUploadedImageFile(form.get("file"), "file", {
        maxDimension: PRESCRIPTION_IMAGE_MAX_DIMENSION,
      });
      imageData = image.data;
      imageName = image.name;
      imageContentType = image.contentType;
      linkedMedicineIds = form
        .getAll("linked_medicine_ids")
        .filter((value): value is string => typeof value === "string");
      body = {
        statement: form.get("statement"),
        agreed: form.get("agreed") === "true",
      };
    } else {
      body = (await request.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
    }
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    if (!isMultipart) {
      const linkedRaw =
        body.linked_medicine_ids ??
        body.linkedMedicines ??
        body.linked_medicines;
      linkedMedicineIds = Array.isArray(linkedRaw)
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
      const optimized = decoded
        ? await optimizeUploadedImage(decoded, {
            maxDimension: PRESCRIPTION_IMAGE_MAX_DIMENSION,
          })
        : null;
      imageData = optimized?.data ?? null;
      imageName = optimized?.name ?? "";
      imageContentType = optimized?.contentType ?? "";
    }

    const row = await capturePosPrescription(guard.user, {
      linkedMedicineIds,
      imageData,
      imageName,
      imageContentType,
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
