// GET /api/pharmacies/[id]/login-qr — gateway QR (SVG) + copyable login URL.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { pharmacyLoginUrl } from "@/lib/pharmacy-links";
import { TtlCache } from "@/lib/server-cache";

const QR_TTL_MS = 24 * 60 * 60 * 1000;

export const dynamic = "force-dynamic";

// The QR only encodes the pharmacy login URL, so it can be reused across
// requests long after the pharmacy row itself is re-read.
const qrSvgCache = new TtlCache<string>({
  maxEntries: 256,
  defaultTtlMs: QR_TTL_MS,
});

async function renderQrSvg(loginUrl: string): Promise<string> {
  return qrSvgCache.getOrLoad(loginUrl, async () => {
    const bwipjs = (await import("bwip-js")).default as unknown as {
      toSVG: (opts: Record<string, unknown>) => Promise<string>;
    };
    return bwipjs.toSVG({
      bcid: "qrcode",
      text: loginUrl,
      scale: 6,
      includetext: false,
    });
  }, QR_TTL_MS);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return json({ detail: "Pharmacy not found." }, { status: 404 });
  }
  const pharmacy = await prisma.pharmacy.findUnique({
    where: { id: BigInt(id) },
    select: { id: true, name: true },
  });
  if (!pharmacy) return json({ detail: "Pharmacy not found." }, { status: 404 });

  const loginUrl = pharmacyLoginUrl(pharmacy.id, env.publicUrl);
  let qrSvg: string | null = null;
  try {
    qrSvg = await renderQrSvg(loginUrl);
  } catch {
    qrSvg = null;
  }

  return json(
    {
      pharmacy_id: pharmacy.id.toString(),
      pharmacy_name: pharmacy.name,
      login_url: loginUrl,
      qr_svg: qrSvg,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600",
      },
    },
  );
}
