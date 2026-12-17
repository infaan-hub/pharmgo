"use client";

// Shared visual pieces for on-screen thermal label cards: a stretched
// bwip-js SVG barcode and the circular pharmacy logo badge.

import * as React from "react";
import { cn } from "@/lib/utils";

/** Format an ISO/date string as YYYY-MM-DD for compact label expiry lines. */
export function formatLabelExpiry(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso?.[1]) return iso[1];
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** Circular pharmacy photo badge with the Pharm Platform logo fallback. */
export function PharmacyLogoBadge({
  imageUrl,
  alt = "Pharmacy logo",
  className,
}: {
  imageUrl?: string | null;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  const src =
    !failed && imageUrl ? imageUrl : "/pharm-platform-logo-circle.png";

  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DFE3E6] bg-[#EDF9EE] p-[2px]",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full rounded-full object-cover"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

/**
 * Code 128 SVG stretched to fill its container width/height with crisp
 * edges, matching the large barcode band on the printed label.
 */
export function BarcodeSvg({
  code,
  className,
}: {
  code: string;
  className?: string;
}) {
  const [markup, setMarkup] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setMarkup(null);
    (async () => {
      try {
        const bwipjs = (await import("bwip-js")).default as unknown as {
          toSVG: (opts: Record<string, unknown>) => string;
        };
        const svg = bwipjs.toSVG({
          bcid: "code128",
          text: code,
          scale: 3,
          height: 15,
          includetext: false,
        });
        if (!cancelled) {
          setMarkup(
            svg.replace(
              /^<svg\b/,
              '<svg preserveAspectRatio="none" shape-rendering="crispEdges"',
            ),
          );
        }
      } catch {
        // The printed code text below remains as the fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (!markup) {
    return (
      <span
        className="flex h-full w-full items-center justify-center"
        aria-hidden="true"
      >
        <span className="font-mono text-[10px] tracking-[0.25em] text-[#9AA1AA]">
          |||| || ||||
        </span>
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={`Barcode ${code}`}
      className={cn(
        "block h-full w-full [&_svg]:block [&_svg]:h-full [&_svg]:w-full",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
