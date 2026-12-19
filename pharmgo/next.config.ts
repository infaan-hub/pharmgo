import type { NextConfig } from "next";

const STATIC_ASSET_CACHE =
  "public, max-age=86400, stale-while-revalidate=604800";
const CACHED_PUBLIC_ASSETS = [
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
  "/favicon-16x16.png",
  "/favicon-32x32.png",
  "/pharm-platform-logo.png",
  "/pharm-platform-logo-circle.png",
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compress: true,
  // sharp ships native bindings; keep it external to the server bundle.
  serverExternalPackages: ["sharp"],
  eslint: {
    dirs: ["app", "services", "lib", "components", "middleware.ts"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    remotePatterns: [
      { protocol: "http", hostname: "localhost" },
      { protocol: "https", hostname: "**" },
    ],
  },
  async headers() {
    return [
      // Service worker must always revalidate so push/update logic is fresh.
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=300, stale-while-revalidate=3600",
          },
        ],
      },
      ...CACHED_PUBLIC_ASSETS.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: STATIC_ASSET_CACHE }],
      })),
    ];
  },
};

export default nextConfig;
