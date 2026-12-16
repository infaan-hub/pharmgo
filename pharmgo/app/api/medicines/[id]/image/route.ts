// GET/POST/DELETE /api/medicines/[id]/image — medicine photo (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorerForMedia, requireProductManager } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse, parseUploadedImage } from "@/lib/media";
import { CatalogError, medicineDTO, requireAccessibleMedicine } from "@/services/catalog";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireExplorerForMedia(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    await requireAccessibleMedicine(guard.user, medicineId);
    const row = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { imageData: true, imageContentType: true, pharmacyId: true },
    });
    if (!row?.imageData)
      return json({ detail: "No medicine image." }, { status: 404 });
    return imageResponse(
      row.imageData,
      row.imageContentType,
      "private, no-store, max-age=0",
    );
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    await requireAccessibleMedicine(guard.user, medicineId);
    const image = await parseUploadedImage(request);
    const row = await prisma.medicine.update({
      where: { id: medicineId },
      data: {
        imageData: image.data,
        imageName: image.name,
        imageContentType: image.contentType,
      },
      include: { category: true, pharmacy: true },
      omit: { imageData: true },
    });
    return json(medicineDTO(row));
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const medicineId = parseId(id);
    if (!medicineId) return json({ detail: "Medicine not found." }, { status: 404 });
    await requireAccessibleMedicine(guard.user, medicineId);
    const row = await prisma.medicine.update({
      where: { id: medicineId },
      data: { imageData: null, imageName: "", imageContentType: "" },
      include: { category: true, pharmacy: true },
      omit: { imageData: true },
    });
    return json(medicineDTO(row));
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
export const DELETE = withRls(handleDELETE);
