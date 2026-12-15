"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { CameraIcon } from "@/components/ui/icons";
import { sceneHasNewItem } from "@/lib/visual-item-detection";
import { successBeep } from "@/components/barcode-camera-scanner";

const SAMPLE_W = 64;
const SAMPLE_H = 48;
const SAMPLE_MS = 350;
const COOLDOWN_MS = 900;

/**
 * Visual item counter: place items on a surface one at a time; each newly
 * appearing item increments the count (grayscale frame-diff heuristic).
 */
export function VisualItemCameraCounter({
  onCounted,
}: {
  onCounted: (count: number) => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const backgroundRef = React.useRef<Uint8Array | null>(null);
  const lastCountAtRef = React.useRef(0);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [count, setCount] = React.useState(0);
  const countRef = React.useRef(0);

  const sampleFrame = React.useCallback((): Uint8Array | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
    const image = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
    const out = new Uint8Array(SAMPLE_W * SAMPLE_H);
    for (let i = 0; i < out.length; i++) {
      const r = image.data[i * 4] ?? 0;
      const g = image.data[i * 4 + 1] ?? 0;
      const b = image.data[i * 4 + 2] ?? 0;
      out[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    }
    return out;
  }, []);

  React.useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const current = sampleFrame();
      if (!current) return;
      const background = backgroundRef.current;
      if (!background) {
        backgroundRef.current = current;
        return;
      }
      const now = Date.now();
      if (
        sceneHasNewItem(current, background) &&
        now - lastCountAtRef.current >= COOLDOWN_MS
      ) {
        lastCountAtRef.current = now;
        countRef.current += 1;
        setCount(countRef.current);
        onCounted(countRef.current);
        successBeep();
        backgroundRef.current = current;
      }
    }, SAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [running, sampleFrame, onCounted]);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      backgroundRef.current = null;
      setRunning(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Camera unavailable: ${err.message}`
          : "Camera unavailable on this device.",
      );
    }
  };

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRunning(false);
  };

  const reset = () => {
    countRef.current = 0;
    setCount(0);
    onCounted(0);
    backgroundRef.current = sampleFrame();
  };

  React.useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-[22px] border border-border bg-black">
        <video
          ref={videoRef}
          muted
          playsInline
          className="aspect-[4/3] w-full object-cover"
        />
        <canvas ref={canvasRef} width={SAMPLE_W} height={SAMPLE_H} className="hidden" />
      </div>
      {error ? <p className="text-sm text-warning">{error}</p> : null}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            Counted items
          </p>
          <p
            className="mt-1 font-display text-3xl font-bold tabular-nums text-foreground"
            aria-live="polite"
            aria-atomic="true"
          >
            {count}
          </p>
        </div>
        {!running ? (
          <Button type="button" onClick={() => void start()}>
            <CameraIcon size={17} /> Start counting
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={reset}>
              Reset
            </Button>
            <Button type="button" variant="danger" onClick={stop}>
              Stop
            </Button>
          </div>
        )}
      </div>
      <p className="text-xs leading-relaxed text-faint">
        Place the empty surface in view first (the first frame becomes the
        background), then add items one at a time. Each newly appearing
        item increments the counter — use it to record a physical stock
        count for the selected medicine.
      </p>
    </div>
  );
}
