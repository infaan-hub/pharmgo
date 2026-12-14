import type { MetadataRoute } from "next";

/** Root PWA manifest. Per-pharmacy gateway installs use
 *  /api/pharmacies/[id]/manifest scoped to that pharmacy's sign-in. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PharmGo",
    short_name: "PharmGo",
    description:
      "Pharmacy POS, barcode inventory, prescription verification, and sales analytics.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#141519",
    theme_color: "#4CAF50",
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
}
