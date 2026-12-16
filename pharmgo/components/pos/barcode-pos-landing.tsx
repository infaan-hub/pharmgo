"use client";

import * as React from "react";
import Link from "next/link";
import { PosHeader } from "@/components/pos/pos-ui";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
} from "@/components/ui/icons";
import { Card, CardContent } from "@/components/ui/card";

const INSTORE_POINTS = [
  "Scan every stock label with the camera",
  "Accepted labels beep; duplicates buzz",
  "OTC labels continue straight to the cart",
  "Rx labels open prescription capture first",
];

export function BarcodePosLanding({
  eyebrow,
  title,
}: {
  eyebrow: string;
  title: string;
}) {
  const { user } = useAuth();
  const cameraHref = portalHref(user?.role, "/pos/camera");
  const cartsHref = portalHref(user?.role, "/pos/carts");

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1120px]">
      <PosHeader
        eyebrow={eyebrow}
        title={title}
        description="Open the camera scanner and scan the physical barcode on each unit for a walk-in sale."
      />

      <div className="max-w-[560px]">
        <Link
          href={cameraHref}
          className="group block rounded-2xl border border-white/[0.08] bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary sm:h-12 sm:w-12">
              <CameraIcon size={24} />
            </span>
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              At counter
            </span>
          </div>

          <h2 className="mt-3 font-display text-xl font-semibold text-foreground sm:mt-5 sm:text-2xl">
            Counter
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-muted sm:text-sm">
            Open the camera and scan each physical unit. OTC labels continue
            straight to the cart, while prescription-only labels open Rx
            capture first — then payment.
          </p>

          <ul className="mt-4 space-y-1.5 text-xs text-muted sm:space-y-2">
            {INSTORE_POINTS.map((point) => (
              <li key={point} className="flex items-center gap-2">
                <CheckIcon size={14} className="text-primary" />
                {point}
              </li>
            ))}
          </ul>

          <p className="mt-5 flex items-center justify-between border-t border-white/[0.07] pt-4 text-sm font-semibold text-foreground">
            Open camera scanner
            <ArrowRightIcon size={18} className="text-primary transition group-hover:translate-x-1" />
          </p>
        </Link>

        <Link
          href={cartsHref}
          className="mt-3 block text-sm font-medium text-primary hover:underline"
        >
          Continue an existing scanned cart →
        </Link>
      </div>

      <Card className="mt-6 max-w-[560px]">
        <CardContent className="py-4 text-[13px] leading-relaxed text-muted">
          <strong className="text-foreground">How stock stays true</strong>{" "}
          — every sold unit label is marked sold immediately and disappears
          from the barcode viewer.
        </CardContent>
      </Card>
    </div>
  );
}
