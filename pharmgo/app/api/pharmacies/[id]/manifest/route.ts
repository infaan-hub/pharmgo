// GET /api/pharmacies/[id]/manifest — per-pharmacy PWA manifest.
// Installing from a pharmacy gateway link starts the installed app at that
// pharmacy's sign-in while keeping the same PharmGo app identity (`id: "/"`)
// as installs from the root, under the PharmGo name.
//
// Deliberately DB-free: the manifest must answer fast and reliably while
// Safari/Chrome reads it during "Add to Home Screen", even if the database is
// cold or the pharmacy row was removed after the page loaded.

import { NextRequest, NextResponse } from "next/server";
import { pharmacyLoginPath } from "@/lib/pharmacy-links";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ detail: "Pharmacy not found." }, { status: 404 });
  }

  const startUrl = pharmacyLoginPath(id);
  const manifest = {
    name: "PharmGo",
    short_name: "PharmGo",
    id: "/",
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

  return new NextResponse(JSON.stringify(manifest), {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
