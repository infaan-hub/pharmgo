"use client";

// In the installed app (desktop / iOS / Android), opening the root sends
// signed-out users straight back to the pharmacy login they last used,
// instead of showing the marketing landing page.

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import {
  detectSessionClientKind,
  rememberedLoginPharmacy,
} from "@/lib/auth/client";

export function AppEntryRedirect() {
  const router = useRouter();
  const { user, loading } = useAuth();

  React.useEffect(() => {
    if (loading || user) return;
    if (detectSessionClientKind() !== "app") return;
    const pharmacyId = rememberedLoginPharmacy();
    if (pharmacyId) router.replace(`/login/${pharmacyId}`);
  }, [loading, router, user]);

  return null;
}
