"use client";

import * as React from "react";
import { refreshAccessToken } from "@/lib/api";
import { getAccessToken } from "@/lib/auth/client";

interface MedicineImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}

async function fetchProtectedImage(src: string): Promise<Blob> {
  let token = getAccessToken();
  if (!token) token = (await refreshAccessToken())?.access ?? null;
  if (!token) throw new Error("Your session has expired.");

  const request = (accessToken: string) =>
    fetch(src, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: "include",
      cache: "no-store",
    });

  let response = await request(token);
  if (response.status === 401) {
    token = (await refreshAccessToken())?.access ?? null;
    if (token) response = await request(token);
  }
  if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
  return response.blob();
}

/** Loads protected medicine image URLs with the same Bearer auth as apiGet. */
export function MedicineImage({
  src,
  alt,
  className,
  fallback,
}: MedicineImageProps) {
  const [loaded, setLoaded] = React.useState<{
    src: string;
    objectUrl: string;
  } | null>(null);
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!src?.startsWith("/api/")) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    void fetchProtectedImage(src)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setLoaded({ src, objectUrl });
      })
      .catch(() => {
        if (!cancelled) setFailedSrc(src);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (!src || failedSrc === src) return <>{fallback}</>;

  // Legacy catalog images may be external URLs or data URLs. They are not
  // behind the protected medicine image endpoint and can use a normal img.
  if (!src.startsWith("/api/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        className={className}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  if (loaded?.src !== src) return <>{fallback}</>;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={loaded.objectUrl}
      alt={alt}
      className={className}
      onError={() => setFailedSrc(src)}
    />
  );
}
