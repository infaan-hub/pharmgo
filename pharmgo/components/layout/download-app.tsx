"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { DownloadIcon, XIcon, CheckIcon } from "@/components/ui/icons";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/**
 * "Download App" sidebar entry: one-tap PWA install on Android/desktop
 * Chrome & Edge, Safari instructions on iPhone, confirmation when
 * already installed.
 */
export function DownloadAppButton({ rail = false }: { rail?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [deferred, setDeferred] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = React.useState(false);
  const [isIos, setIsIos] = React.useState(false);

  React.useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIsIos(/iPhone|iPad|iPod/i.test(navigator.userAgent));
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setDeferred(null);
    setOpen(false);
  };

  return (
    <>
      {rail ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group relative flex w-full items-center py-1.5 text-[13px] font-medium text-[#a1a1aa] transition-colors hover:text-[#4caf50] cursor-pointer"
        >
          <span className="flex w-[60px] shrink-0 items-center justify-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl text-white/90 transition-all group-hover:bg-white/10 group-hover:text-[#4caf50]">
              <span className="h-4 w-4 [&>svg]:h-4 [&>svg]:w-4">
                <DownloadIcon size={16} />
              </span>
            </span>
          </span>
          <span className="ml-3.5 flex-1 truncate text-left">Download App</span>
          {installed ? (
            <span className="mr-1 flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
              <CheckIcon size={11} /> Installed
            </span>
          ) : null}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-white/[0.05] hover:text-foreground"
        >
          <DownloadIcon size={19} />
          <span>Download App</span>
          {installed ? (
            <span className="ml-auto flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
              <CheckIcon size={11} /> Installed
            </span>
          ) : null}
        </button>
      )}

      {open ? (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="animate-fade-up w-full max-w-md rounded-t-3xl border border-white/10 bg-card p-6 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="white" aria-hidden="true">
                    <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
                  </svg>
                </div>
                <div>
                  <p className="font-display text-lg font-semibold text-foreground">
                    PharmGo App
                  </p>
                  <p className="text-xs text-muted">POS & inventory for your pharmacy</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-faint hover:bg-white/[0.07] hover:text-foreground"
              >
                <XIcon size={16} />
              </button>
            </div>

            {installed ? (
              <div className="mt-4 rounded-2xl bg-primary/10 px-4 py-3 text-sm text-green-100">
                <p className="font-semibold">You&apos;re all set</p>
                <p className="mt-1 text-xs text-muted">
                  PharmGo is installed on this device. Open it from your home
                  screen for a full-screen pharmacy workspace.
                </p>
              </div>
            ) : deferred ? (
              <>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  Install PharmGo for fast counter work: barcode scanning,
                  offline-free POS, and instant stock alerts — right from
                  your home screen.
                </p>
                <Button className="mt-5 w-full" size="lg" onClick={() => void install()}>
                  <DownloadIcon size={18} /> Download App
                </Button>
              </>
            ) : isIos ? (
              <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted">
                <p>On iPhone, install from Safari:</p>
                <ol className="list-decimal space-y-1.5 pl-5">
                  <li>Tap the <strong className="text-foreground">Share</strong> button in Safari.</li>
                  <li>Choose <strong className="text-foreground">Add to Home Screen</strong>.</li>
                  <li>Tap <strong className="text-foreground">Add</strong> — PharmGo opens full-screen.</li>
                </ol>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted">
                <p>To install PharmGo on this device:</p>
                <ol className="list-decimal space-y-1.5 pl-5">
                  <li>Open your browser menu (⋮).</li>
                  <li>Choose <strong className="text-foreground">Install app</strong> / <strong className="text-foreground">Add to Home screen</strong>.</li>
                  <li>Confirm — PharmGo opens like a native app.</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
