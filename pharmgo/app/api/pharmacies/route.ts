// GET /api/pharmacies — public pharmacy picker list.

import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { serializePublicPharmacy } from "@/services/pharmacy.service";

export async function GET() {
  try {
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
  } catch (err) {
    // Neon compute may be waking from suspend on first hit — surface a
    // retryable 503 (JSON) instead of an unhandled HTML 500.
    console.error("[pharmacies] list failed:", err);
    return json(
      { detail: "Database is temporarily unavailable. Please retry." },
      { status: 503 },
    );
  }
}
