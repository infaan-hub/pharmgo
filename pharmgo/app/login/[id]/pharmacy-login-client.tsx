"use client";

import * as React from "react";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import {
  PharmacyOnboarding,
  onboardingStorageKey,
  type OnboardingPharmacy,
} from "@/components/onboarding/pharmacy-onboarding";
import { BuildingIcon } from "@/components/ui/icons";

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
      <div className="flex min-h-[85dvh] items-center justify-center px-4 py-10">
        <PharmacyOnboarding
          pharmacy={pharmacy}
          onDone={() => setShowOnboarding(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-card shadow-2xl">
        {pharmacy?.image_url ? (
          <div className="relative h-44">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pharmacy.image_url}
              alt={pharmacy.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-card via-transparent to-transparent" />
          </div>
        ) : null}
        <div className="p-6 sm:p-8" style={pharmacy?.image_url ? { marginTop: -48 } : undefined}>
          <div className="relative mb-5 flex items-center gap-3">
            {!pharmacy?.image_url ? (
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <BuildingIcon size={28} />
              </span>
            ) : null}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                Pharmacy sign-in
              </p>
              <h1 className="truncate font-display text-2xl font-semibold text-foreground">
                {pharmacy?.name ?? "Pharmacy"}
              </h1>
              {pharmacy ? (
                <p className="truncate text-sm text-muted">
                  {[pharmacy.location, pharmacy.phone].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          </div>

          {!checked ? null : pharmacy ? (
            <LoginForm pharmacyId={pharmacyId} pharmacyName={pharmacy.name} />
          ) : (
            <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-amber-100">
              This pharmacy link could not be found.{" "}
              <Link href="/" className="font-semibold underline">
                Pick a pharmacy
              </Link>
            </div>
          )}
        </div>
      </div>
      <p className="mt-5 text-center text-xs text-faint">
        Managers and dispensers sign in here with the account assigned to
        this pharmacy.
      </p>
    </div>
  );
}
