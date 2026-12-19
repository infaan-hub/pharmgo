// GET/POST /api/prescriptions — pharmacy-scoped prescription queue.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import {
  decodeBase64Image,
  MediaError,
  optimizeUploadedImage,
  parseUploadedImageFile,
} from "@/lib/media";
import { PRESCRIPTION_IMAGE_MAX_DIMENSION } from "@/lib/image-optimize";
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
    const isMultipart = request.headers
      .get("content-type")
      ?.includes("multipart/form-data");
    let body: Record<string, unknown> | null;
    let imageData: Uint8Array | null = null;
    let imageName = "";
    let imageContentType = "";
    let linkedMedicineIds: string[] | undefined;

    if (isMultipart) {
      const form = await request.formData().catch(() => null);
      if (!form) throw new MediaError("Expected a multipart form upload.");
      const image = await parseUploadedImageFile(form.get("file"), "file", {
        maxDimension: PRESCRIPTION_IMAGE_MAX_DIMENSION,
      });
      imageData = image.data;
      imageName = image.name;
      imageContentType = image.contentType;
      body = {
        file: image.name,
        patient_name: form.get("patient_name"),
        patient_phone: form.get("patient_phone"),
      };
      linkedMedicineIds = form
        .getAll("linked_medicine_ids")
        .filter((value): value is string => typeof value === "string");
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
      const decoded = decodeBase64Image(body.image);
      const imageWasProvided =
        body.image !== undefined &&
        body.image !== null &&
        body.image !== "";
      if (imageWasProvided && !decoded) {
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
    if (!isMultipart) {
      const linkedRaw =
        body.linked_medicine_ids ??
        body.linkedMedicines ??
        body.linked_medicines;
      linkedMedicineIds = Array.isArray(linkedRaw)
        ? linkedRaw.map(String)
        : undefined;
    }
    const row = await createPrescription(guard.user, {
      file: typeof body.file === "string" ? body.file : null,
      imageData,
      imageName,
      imageContentType,
      patientName:
        typeof body.patient_name === "string" ? body.patient_name : undefined,
      patientPhone:
        typeof body.patient_phone === "string" ? body.patient_phone : undefined,
      linkedMedicineIds,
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
