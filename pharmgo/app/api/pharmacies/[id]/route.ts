// GET /api/pharmacies/[id] — public pharmacy detail (login page).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { TtlCache } from "@/lib/server-cache";
import { serializePublicPharmacy } from "@/services/pharmacy.service";

type PublicPharmacyPayload = ReturnType<typeof serializePublicPharmacy>;

export const dynamic = "force-dynamic";

const detailCache = new TtlCache<PublicPharmacyPayload | null>({
  maxEntries: 500,
  defaultTtlMs: 10_000,
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return json({ detail: "Pharmacy not found." }, { status: 404 });
  }
  try {
    const row = await detailCache.getOrLoad(id, async () => {
      const pharmacy = await prisma.pharmacy.findUnique({
        where: { id: BigInt(id) },
        select: {
          id: true,
          name: true,
          location: true,
          phone: true,
          imageName: true,
          imageContentType: true,
          updatedAt: true,
        },
      });
      return pharmacy ? serializePublicPharmacy(pharmacy) : null;
    });
    if (!row) return json({ detail: "Pharmacy not found." }, { status: 404 });
    return json(row, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=120",
      },
    });
  } catch (err) {
    console.error("[pharmacies] detail failed:", err);
    return json(
      { detail: "Database is temporarily unavailable. Please retry." },
      { status: 503 },
    );
  }
}
