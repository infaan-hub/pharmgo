"use client";

import * as React from "react";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import {
  PharmacyOnboarding,
  onboardingStorageKey,
  type OnboardingPharmacy,
} from "@/components/onboarding/pharmacy-onboarding";

export function PharmacyLoginClient({
  pharmacyId,
  pharmacy,
}: {
  pharmacyId: string;
  pharmacy: OnboardingPharmacy | null;
}) {
  const [showOnboarding, setShowOnboarding] = React.useState(false);
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    let seen = false;
    try {
      seen = Boolean(window.localStorage.getItem(onboardingStorageKey(pharmacyId)));
    } catch {
      seen = false;
    }
    if (standalone && !seen && pharmacy) setShowOnboarding(true);
    setChecked(true);
  }, [pharmacy, pharmacyId]);

  if (showOnboarding && pharmacy) {
    return (
      <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
        <PharmacyOnboarding
          pharmacy={pharmacy}
          onDone={() => setShowOnboarding(false)}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-[84vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] space-y-6">
        <div className="space-y-3 text-center">
          <span className="inline-flex items-center gap-3 text-foreground">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#D2E2EC]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="#1C1C1E" aria-hidden="true" className="h-5 w-auto max-w-[80%]">
                <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
              </svg>
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              PharmGo
            </span>
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {pharmacy?.name ?? "Pharmacy sign-in"}
            </h1>
            <p className="text-sm text-muted">
              {pharmacy
                ? [pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ")
                : "Sign in with your assigned staff account."}
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-[22px] border border-border bg-[#2a2a2e] shadow-card">
          {pharmacy?.image_url ? (
            <div className="relative h-36">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pharmacy.image_url}
                alt={pharmacy.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#2a2a2e] via-transparent to-transparent" />
            </div>
          ) : null}
          <div className="p-6">
            {!checked ? null : pharmacy ? (
              <LoginForm pharmacyId={pharmacyId} pharmacyName={pharmacy.name} />
            ) : (
              <div className="rounded-[10px] border border-danger/25 bg-danger-soft px-3 py-2 text-xs text-danger">
                This pharmacy link could not be found.{" "}
                <Link href="/" className="font-semibold underline">
                  Pick a pharmacy
                </Link>
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-muted">
          Managers and dispensers sign in here with the account assigned to
          this pharmacy.
        </p>
      </div>
    </div>
  );
}
