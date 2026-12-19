"use client";

import * as React from "react";
import { getOrLoadProtectedImage } from "@/lib/protected-image-cache";
import { fetchProtectedImage } from "@/lib/protected-image-fetch";

interface MedicineImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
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
    void getOrLoadProtectedImage(src, () => fetchProtectedImage(src))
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
        loading="lazy"
        decoding="async"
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
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
    />
  );
}
