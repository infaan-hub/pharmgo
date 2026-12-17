"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  BarcodeIcon,
  CameraIcon,
  PillIcon,
  ReceiptIcon,
  ArrowRightIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export interface OnboardingPharmacy {
  id: string;
  name: string;
  location: string;
  phone: string;
  image_url: string | null;
}

export function onboardingStorageKey(pharmacyId: string): string {
  return `pg_onboard_${pharmacyId}`;
}

/** Four-slide installed-app tutorial shown on first standalone visit to a
 *  pharmacy's sign-in link. Completion is remembered per pharmacy. */
export function PharmacyOnboarding({
  pharmacy,
  onDone,
}: {
  pharmacy: OnboardingPharmacy;
  onDone: () => void;
}) {
  const [index, setIndex] = React.useState(0);
  const slides = [
    {
      icon: (
        <span className="flex h-24 w-24 items-center justify-center rounded-[2rem] bg-primary shadow-[0_18px_40px_rgba(210,226,236,0.45)]">
          <svg width="52" height="52" viewBox="0 0 24 24" fill="#1C1C1E" aria-hidden="true">
            <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
          </svg>
        </span>
      ),
      title: "Welcome to PharmGo",
      body: "Your pharmacy workspace for counter sales, stock, and barcodes — installed right on this device.",
    },
    {
      icon: (
        <span className="flex h-24 w-24 items-center justify-center rounded-[2rem] border border-primary/30 bg-primary/10 text-primary">
          <CameraIcon size={46} />
        </span>
      ),
      title: "Scan → Sell → Receipt",
      body: "Scan each medicine's unit label at the counter. Accepted labels beep, duplicates buzz, and checkout stamps every label sold.",
    },
    {
      icon: (
        <span className="flex h-24 w-24 items-center justify-center rounded-[2rem] border border-primary/30 bg-primary/10 text-primary">
          <PillIcon size={46} />
        </span>
      ),
      title: "Stock stays true",
      body: "Receiving, counts, damaged and expired write-offs all keep quantities and labels in sync — with a full movement ledger.",
    },
    {
      icon: pharmacy.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={pharmacy.image_url}
          alt={pharmacy.name}
          className="h-24 w-24 rounded-[2rem] object-cover"
        />
      ) : (
        <span className="flex h-24 w-24 items-center justify-center rounded-[2rem] border border-primary/30 bg-primary/10 text-primary">
          <ReceiptIcon size={46} />
        </span>
      ),
      title: pharmacy.name,
      body: [pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ") || "Your pharmacy workspace is ready.",
    },
  ];

  const slide = slides[index]!;
  const isLast = index === slides.length - 1;

  const finish = () => {
    try {
      window.localStorage.setItem(onboardingStorageKey(pharmacy.id), "done");
    } catch {
      // ignore
    }
    onDone();
  };

  return (
    <div className="mx-auto w-full max-w-md text-center">
      <div className="onboarding-slide-in flex justify-center" key={index}>
        <div className="onboarding-pop">{slide.icon}</div>
      </div>
      <h2 className="mt-6 font-display text-3xl font-bold text-foreground">
        {slide.title}
      </h2>
      <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-muted">
        {slide.body}
      </p>

      <div className="mt-8 flex items-center justify-center gap-2">
        {slides.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Slide ${i + 1}`}
            onClick={() => setIndex(i)}
            className={cn(
              "h-2 rounded-full transition-all",
              i === index ? "w-8 bg-primary" : "w-2 bg-white/20 hover:bg-white/40",
            )}
          />
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={finish}
          className="px-2 py-2 text-sm font-semibold uppercase tracking-wider text-faint hover:text-foreground"
        >
          Skip
        </button>
        <Button
          size="lg"
          onClick={() => (isLast ? finish() : setIndex((i) => i + 1))}
        >
          {isLast ? "Get Started" : "Next"} <ArrowRightIcon size={17} />
        </Button>
      </div>

      <p className="mt-5 flex items-center justify-center gap-2 text-[11px] text-faint">
        <BarcodeIcon size={13} /> PharmGo Pharmacy POS
      </p>
    </div>
  );
}
