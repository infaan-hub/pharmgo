"use client";

import * as React from "react";
import { getOrLoadProtectedImage } from "@/lib/protected-image-cache";
import { fetchProtectedImage } from "@/lib/protected-image-fetch";

interface ProtectedImageProps {
  src: string | null | undefined;
  alt?: string;
  className?: string;
}

/** Renders a protected `/api/...` image through the blob cache, falling
 * back to a plain img for legacy (non-API) srcs. */
export function ProtectedImage({
  src,
  alt,
  className,
}: ProtectedImageProps) {
  const [objectUrl, setObjectUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!src || !src.startsWith("/api/")) return;
    let cancelled = false;
    let url: string | null = null;
    void getOrLoadProtectedImage(src, () => fetchProtectedImage(src))
      .then((blob) => {
        url = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        setObjectUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);

  if (!src) return null;
  if (!src.startsWith("/api/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt ?? ""} className={className} />
    );
  }
  if (failed || !objectUrl) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={objectUrl}
      alt={alt ?? ""}
      className={className}
      loading="lazy"
      decoding="async"
    />
  );
}
