// GET /api/pharmacies/[id]/manifest — per-pharmacy PWA manifest.
// Installing from a pharmacy gateway link scopes the installed app to
// that pharmacy's sign-in (id + start_url), always under the PharmGo name.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { pharmacyLoginPath } from "@/lib/pharmacy-links";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ detail: "Pharmacy not found." }, { status: 404 });
  }
  const pharmacy = await prisma.pharmacy.findUnique({
    where: { id: BigInt(id) },
    select: { id: true, name: true },
  });
  if (!pharmacy) {
    return NextResponse.json({ detail: "Pharmacy not found." }, { status: 404 });
  }

  const startUrl = pharmacyLoginPath(pharmacy.id);
  const manifest = {
    name: "PharmGo",
    short_name: "PharmGo",
    description: "Pharmacy POS, inventory, prescriptions, and sales analytics.",
    id: startUrl,
    start_url: startUrl,
    scope: "/",
    display: "standalone",
    background_color: "#141519",
    theme_color: "#D2E2EC",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=3600",
      Location: `${env.publicUrl}${startUrl}`,
    },
  });
}
