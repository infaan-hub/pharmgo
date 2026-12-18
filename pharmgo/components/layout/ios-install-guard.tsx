"use client";

import * as React from "react";
import { XIcon } from "@/components/ui/icons";

/**
 * iOS browsers cannot hide Safari's buttons on their own. In Safari (and in
 * in-app browsers such as WhatsApp/Instagram) this guides the user to
 * install PharmGo so it runs full screen. Renders nothing elsewhere or once
 * installed.
 */
export function IosInstallGuard() {
  const [mode, setMode] = React.useState<"safari" | "in-app" | null>(null);

  React.useEffect(() => {
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (!isIos || isStandalone) return;
    const inAppBrowser = /CriOS|FxiOS|Instagram|FBAN|FBAV|WhatsApp/i.test(ua);
    setMode(inAppBrowser ? "in-app" : "safari");
  }, []);

  if (!mode) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[70] px-4 pb-4 print:hidden">
      <div className="relative mx-auto max-w-md rounded-2xl border border-white/12 bg-card/95 p-4 shadow-2xl backdrop-blur">
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setMode(null)}
          className="absolute right-3 top-3 rounded-full p-1 text-faint hover:bg-white/[0.07] hover:text-foreground"
        >
          <XIcon size={15} />
        </button>
        {mode === "safari" ? (
          <>
            <p className="pr-6 text-sm font-semibold text-foreground">
              Install PharmGo to hide the Safari buttons
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Tap Share → “Add to Home Screen”. Opened from the home screen,
              PharmGo runs full screen without Safari&apos;s toolbar.
            </p>
          </>
        ) : (
          <>
            <p className="pr-6 text-sm font-semibold text-foreground">
              Open this link in Safari to install the app
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              This in-app browser can&apos;t add PharmGo to your home screen.
              Tap Safari (or Share → Open in Safari), then Share → “Add to
              Home Screen” so the installed app works without browser buttons.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
