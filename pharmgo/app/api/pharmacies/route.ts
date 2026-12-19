// GET /api/pharmacies — public pharmacy picker list.

import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { TtlCache } from "@/lib/server-cache";
import { serializePublicPharmacy } from "@/services/pharmacy.service";

type PublicPharmacyPayload = ReturnType<typeof serializePublicPharmacy>[];

export const dynamic = "force-dynamic";

const listCache = new TtlCache<PublicPharmacyPayload>({
  maxEntries: 8,
  defaultTtlMs: 10_000,
});

export async function GET() {
  try {
    const payload = await listCache.getOrLoad("public-pharmacies", async () => {
      const rows = await prisma.pharmacy.findMany({
        orderBy: { name: "asc" },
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
      return rows.map(serializePublicPharmacy);
    });
    return json(payload, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=15, stale-while-revalidate=120",
      },
    });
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
