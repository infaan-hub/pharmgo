// GET /api/pharmacies/[id] — public pharmacy detail (login page).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { serializePublicPharmacy } from "@/services/pharmacy.service";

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
    select: {
      id: true,
      name: true,
      location: true,
      phone: true,
      imageName: true,
      imageContentType: true,
      imageData: true,
      updatedAt: true,
    },
  });
  if (!row) return json({ detail: "Pharmacy not found." }, { status: 404 });
  return json(serializePublicPharmacy(row));
}
