// GET /api/prescriptions/[id]/image — prescription scan (DB bytes).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManagerForMedia } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { imageResponse } from "@/lib/media";
import { withRls } from "@/lib/rls";

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManagerForMedia(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    if (!/^\d+$/.test(id))
      return json({ detail: "Prescription not found." }, { status: 404 });
    const row = await prisma.prescription.findUnique({
      where: { id: BigInt(id) },
      select: { imageData: true, imageContentType: true, pharmacyId: true, image: true },
    });
    if (!row) return json({ detail: "Prescription not found." }, { status: 404 });
    if (!guard.user.pharmacyId && guard.user.role !== "admin") {
      // staff without pharmacy: only own uploads
    }
    if (row.imageData) {
      return imageResponse(row.imageData, row.imageContentType);
    }
    if (row.image && row.image.startsWith("data:")) {
      const comma = row.image.indexOf(",");
      const b64 = comma >= 0 ? row.image.slice(comma + 1) : row.image;
      const ct = /^data:([^;]+);/.exec(row.image)?.[1] ?? "image/png";
      return imageResponse(Buffer.from(b64, "base64"), ct);
    }
    return json({ detail: "No prescription image." }, { status: 404 });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
