"use client";

import * as React from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CameraIcon, XIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

// One persistent AudioContext for every scan beep. Browsers cap the number
// of contexts, so it is created lazily once and resumed on each use.
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}

function beep(
  freq: number,
  ms: number,
  delayMs = 0,
  type: OscillatorType = "square",
) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const start = ctx.currentTime + delayMs / 1000;
    const end = start + ms / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(end);
  } catch {
    // audio unavailable — ignore
  }
}

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // vibration unavailable — ignore
  }
}

/** Accepted scan: 1200 Hz square beep + a short vibration. */
export function successBeep() {
  beep(1200, 110, 0, "square");
  vibrate(60);
}

/** Declined scan: double buzz at 220 Hz then 170 Hz. */
export function errorBuzz() {
  beep(220, 120, 0, "square");
  beep(170, 160, 130, "square");
}

export function BarcodeCameraScanner({
  onScan,
  onClose,
  title = "Scan barcode",
  continuous = false,
}: {
  onScan: (code: string) => void | Promise<void>;
  onClose?: () => void;
  title?: string;
  continuous?: boolean;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [manual, setManual] = React.useState("");
  const [lastCode, setLastCode] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const lastHandledRef = React.useRef<{ code: string; at: number }>({
    code: "",
    at: 0,
  });
  const onScanRef = React.useRef(onScan);
  onScanRef.current = onScan;

  React.useEffect(() => {
    let cancelled = false;
    let controls: { stop: () => void } | undefined;
    const reader = new BrowserMultiFormatReader();

    (async () => {
      try {
        if (!videoRef.current) return;
        controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (!result || cancelled) return;
            const code = result.getText().trim();
            if (!code) return;
            const now = Date.now();
            const recent =
              lastHandledRef.current.code === code &&
              now - lastHandledRef.current.at < 1800;
            if (recent) return;
            lastHandledRef.current = { code, at: now };
            setLastCode(code);
            void (async () => {
              setBusy(true);
              try {
                await onScanRef.current(code);
                successBeep();
              } catch {
                errorBuzz();
              } finally {
                setBusy(false);
                if (!continuous) onClose?.();
              }
            })();
          },
        );
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? `Camera unavailable: ${err.message}. Enter the code manually below.`
              : "Camera unavailable. Enter the code manually below.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        controls?.stop();
      } catch {
        // ignore
      }
    };
  }, [continuous, onClose]);

  const submitManual = async () => {
    const code = manual.trim();
    if (!code) return;
    setLastCode(code);
    setBusy(true);
    try {
      await onScanRef.current(code);
      successBeep();
      setManual("");
      if (!continuous) onClose?.();
    } catch {
      errorBuzz();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <CameraIcon size={18} className="text-primary" /> {title}
        </p>
        {onClose ? (
          <button
            type="button"
            aria-label="Close scanner"
            onClick={onClose}
            className="rounded-lg p-1.5 text-faint hover:bg-white/[0.07] hover:text-foreground"
          >
            <XIcon size={17} />
          </button>
        ) : null}
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black">
        <video
          ref={videoRef}
          muted
          playsInline
          className="aspect-[4/3] w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-x-10 top-1/2 h-40 -translate-y-1/2">
            <span className="absolute left-0 top-0 h-9 w-9 rounded-tl-xl border-l-[3px] border-t-[3px] border-[#D2E2EC]" />
            <span className="absolute right-0 top-0 h-9 w-9 rounded-tr-xl border-r-[3px] border-t-[3px] border-[#D2E2EC]" />
            <span className="absolute bottom-0 left-0 h-9 w-9 rounded-bl-xl border-b-[3px] border-l-[3px] border-[#D2E2EC]" />
            <span className="absolute bottom-0 right-0 h-9 w-9 rounded-br-xl border-b-[3px] border-r-[3px] border-[#D2E2EC]" />
            <span className="onboarding-scanline absolute left-2 right-2 top-2 h-0.5 rounded-full bg-[#D2E2EC]/90 shadow-[0_0_12px_rgba(210,226,236,0.9)]" />
          </div>
        </div>
        {busy ? (
          <div className="absolute inset-x-0 top-0 bg-primary/90 px-3 py-1.5 text-center text-xs font-bold text-canvas">
            Checking…
          </div>
        ) : null}
      </div>

      {error ? <p className="text-sm text-warning">{error}</p> : null}
      {lastCode ? (
        <p className="rounded-xl bg-primary/10 px-3 py-2 text-sm text-[#D2E2EC]">
          Last scanned: <strong>{lastCode}</strong>
        </p>
      ) : null}

      <div className={cn("flex gap-2")}>
        <Input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submitManual();
            }
          }}
          placeholder="Or type / paste a barcode code"
          aria-label="Barcode code"
        />
        <Button type="button" onClick={() => void submitManual()} disabled={busy || !manual.trim()}>
          Add
        </Button>
      </div>
      <p className="text-xs text-faint">
        Point the camera at a Code-128 label. Keep scanning
        {continuous ? " — close when finished." : "."}
      </p>
    </div>
  );
}
