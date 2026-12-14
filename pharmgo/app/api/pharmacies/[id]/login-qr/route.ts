// GET /api/pharmacies/[id]/login-qr — gateway QR (SVG) + copyable login URL.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { pharmacyLoginUrl } from "@/lib/pharmacy-links";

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
    const bwipjs = (await import("bwip-js")).default as unknown as {
      toSVG: (opts: Record<string, unknown>) => Promise<string>;
    };
    qrSvg = await bwipjs.toSVG({
      bcid: "qrcode",
      text: loginUrl,
      scale: 6,
      includetext: false,
    });
  } catch {
    qrSvg = null;
  }

  return json({
    pharmacy_id: pharmacy.id.toString(),
    pharmacy_name: pharmacy.name,
    login_url: loginUrl,
    qr_svg: qrSvg,
  });
}
