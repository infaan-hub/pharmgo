// GET /api/pharmacies/[id]/image — pharmacy photo (DB bytes, public).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { imageResponse } from "@/lib/media";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return json({ detail: "Pharmacy not found." }, { status: 404 });
  }
  const row = await prisma.pharmacy.findUnique({
    where: { id: BigInt(id) },
    select: { imageData: true, imageContentType: true },
  });
  if (!row?.imageData) {
    return json({ detail: "No pharmacy image." }, { status: 404 });
  }
  return imageResponse(row.imageData, row.imageContentType, "public, max-age=86400");
}
