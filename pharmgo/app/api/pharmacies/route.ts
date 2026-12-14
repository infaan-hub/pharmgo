// GET /api/pharmacies — public pharmacy picker list.

import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { serializePublicPharmacy } from "@/services/pharmacy.service";

export async function GET() {
  const rows = await prisma.pharmacy.findMany({
    orderBy: { name: "asc" },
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
  return json(rows.map(serializePublicPharmacy));
}
