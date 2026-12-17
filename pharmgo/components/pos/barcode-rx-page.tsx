"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMarketPosCart } from "@/hooks/useMarketPosCart";
import { useAuth } from "@/components/auth/auth-provider";
import { portalHref } from "@/lib/auth/roles";
import { apiPost, apiUpload, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  CameraIcon,
  CheckIcon,
  ClipboardIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { appendImageFile } from "@/lib/image-upload";
import type { PrescriptionDTO } from "@/types/api";

type CaptureMode = "camera" | "statement";

function RxCapturePanel({
  rxItems,
  onCaptured,
  onKeepExisting,
}: {
  rxItems: Array<{ id: string; name: string }>;
  onCaptured: (dto: PrescriptionDTO) => void;
  onKeepExisting?: () => void;
}) {
  const [mode, setMode] = React.useState<CaptureMode>("camera");
  const [cameraState, setCameraState] = React.useState<
    "starting" | "live" | "error"
  >("starting");
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = React.useState(0);
  const [capturedImage, setCapturedImage] = React.useState<string | null>(null);
  const [statement, setStatement] = React.useState("");
  const [agreed, setAgreed] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const stopStream = React.useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  React.useEffect(() => {
    if (mode !== "camera" || capturedImage) return;
    let cancelled = false;
    setCameraState("starting");
    setCameraError(null);

    const start = async () => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (!cancelled) {
          setCameraState("error");
          setCameraError(
            "Camera is not available on this device. Upload a photo or write a statement instead.",
          );
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        if (!cancelled) setCameraState("live");
      } catch {
        if (!cancelled) {
          stopStream();
          setCameraState("error");
          setCameraError(
            "Could not open the camera. Allow camera access, upload a photo, or write a statement instead.",
          );
        }
      }
    };
    void start();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [mode, capturedImage, cameraAttempt, stopStream]);

  React.useEffect(() => () => stopStream(), [stopStream]);

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("Camera is still starting — wait a moment and try again.");
      return;
    }
    const maxDimension = 1280;
    const scale = Math.min(
      1,
      maxDimension / Math.max(video.videoWidth, video.videoHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Could not capture the photo. Try uploading an image instead.");
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturedImage(canvas.toDataURL("image/jpeg", 0.82));
    setError(null);
    stopStream();
  };

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) {
      setError("Choose a PNG, JPEG, WEBP, or GIF image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image is larger than 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCapturedImage(reader.result);
        setError(null);
      }
    };
    reader.onerror = () =>
      setError("Could not read that image. Try another file.");
    reader.readAsDataURL(file);
  };

  const savePrescription = async (payload: Record<string, unknown>) => {
    setError(null);
    setSubmitting(true);
    try {
      const image = payload.image;
      let dto: PrescriptionDTO;
      if (typeof image === "string" && image) {
        const blob = await (await fetch(image)).blob();
        const form = new FormData();
        await appendImageFile(
          form,
          new File([blob], "prescription-capture.jpg", { type: blob.type }),
        );
        rxItems.forEach((item) =>
          form.append("linked_medicine_ids", item.id),
        );
        dto = await apiUpload<PrescriptionDTO>(
          "/api/prescriptions/capture/",
          form,
        );
      } else {
        dto = await apiPost<PrescriptionDTO>("/api/prescriptions/capture/", {
          ...payload,
          linked_medicine_ids: rxItems.map((item) => item.id),
        });
      }
      onCaptured(dto);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitPhoto = () => {
    if (!capturedImage) return;
    void savePrescription({ image: capturedImage });
  };

  const submitStatement = () => {
    const trimmed = statement.trim();
    if (!trimmed) {
      setError("Write a prescription statement before continuing.");
      return;
    }
    if (!agreed) {
      setError("Agree to the written statement before continuing.");
      return;
    }
    void savePrescription({ statement: trimmed, agreed: true });
  };

  const switchMode = (next: CaptureMode) => {
    if (next === mode) return;
    setMode(next);
    setCapturedImage(null);
    setError(null);
    stopStream();
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card>
        <CardHeader
          title="Capture prescription"
          subtitle="Take a clear photo or write what the prescription says."
        />
        <CardContent className="space-y-4 py-4">
          <div
            role="tablist"
            aria-label="Prescription capture method"
            className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.06] bg-white/[0.03] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "camera"}
              onClick={() => switchMode("camera")}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-colors",
                mode === "camera"
                  ? "bg-primary text-canvas shadow-sm"
                  : "text-muted hover:text-foreground",
              )}
            >
              <CameraIcon size={15} /> Capture photo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "statement"}
              onClick={() => switchMode("statement")}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-colors",
                mode === "statement"
                  ? "bg-primary text-canvas shadow-sm"
                  : "text-muted hover:text-foreground",
              )}
            >
              <ClipboardIcon size={15} /> Write statement
            </button>
          </div>

          {mode === "camera" ? (
            capturedImage ? (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={capturedImage}
                    alt="Captured prescription"
                    className="max-h-[380px] w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setCapturedImage(null);
                      setError(null);
                    }}
                    disabled={submitting}
                  >
                    Retake
                  </Button>
                  <Button onClick={submitPhoto} loading={submitting}>
                    Save photo &amp; continue
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {cameraState !== "live" ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 px-4 text-center text-xs text-white/80">
                      {cameraState === "starting"
                        ? "Opening camera…"
                        : cameraError}
                    </div>
                  ) : null}
                </div>
                {cameraState === "error" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setCameraAttempt((n) => n + 1)}
                    >
                      Try camera again
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Upload photo
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={capturePhoto}
                      disabled={cameraState !== "live"}
                    >
                      <CameraIcon size={15} /> Capture photo
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Upload photo instead
                    </Button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={handleFile}
                />
                <p className="text-xs text-faint">
                  Frame the whole prescription clearly, then capture. The photo
                  is attached to this sale.
                </p>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <Field
                label="Prescription statement"
                hint="Write the medicine, dose, duration, and prescriber shown on the prescription."
              >
                <Textarea
                  rows={5}
                  value={statement}
                  onChange={(e) => setStatement(e.target.value)}
                  placeholder="e.g. Amoxicillin 500mg — 1 capsule three times daily for 5 days. Prescribed by Dr. ..."
                  disabled={submitting}
                />
              </Field>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-xs leading-relaxed text-muted sm:text-sm">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#D2E2EC]"
                  disabled={submitting}
                />
                <span>
                  I agree this written statement is accurate and matches the
                  prescription presented by the customer.
                </span>
              </label>
              <Button
                className="w-full"
                size="lg"
                onClick={submitStatement}
                loading={submitting}
                disabled={!statement.trim() || !agreed}
              >
                Agree &amp; continue to cart
              </Button>
            </div>
          )}

          {error ? (
            <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-100">
              {error}
            </p>
          ) : null}
          {onKeepExisting ? (
            <button
              type="button"
              onClick={onKeepExisting}
              disabled={submitting}
              className="cursor-pointer text-xs font-semibold text-primary hover:underline disabled:opacity-50"
            >
              Keep the existing prescription instead
            </button>
          ) : null}
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader
          title="Prescription must cover"
          subtitle={`${rxItems.length} Rx medicine${rxItems.length === 1 ? "" : "s"} in this cart`}
        />
        <CardContent className="space-y-2 py-3">
          {rxItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2.5"
            >
              <span className="min-w-0 truncate text-sm font-medium text-foreground">
                {item.name}
              </span>
              <Badge tone="warning">Rx</Badge>
            </div>
          ))}
          <p className="pt-1 text-xs leading-relaxed text-faint">
            The captured prescription is saved as approved for this sale and
            recorded in the pharmacy prescription records.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function BarcodeRxPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const cart = useMarketPosCart();
  const portal = (path: string) => portalHref(user?.role, path);
  const [captureNew, setCaptureNew] = React.useState(false);

  const rxMap = new Map<string, string>();
  for (const scan of cart.settled) {
    if (scan.requiresPrescription && scan.medicineId) {
      rxMap.set(scan.medicineId, scan.medicineName);
    }
  }
  const rxItems = Array.from(rxMap, ([id, name]) => ({ id, name }));
  const existingCovered =
    cart.hasRxItems && cart.prescriptionCoversRx && cart.prescription !== null;

  const handleCaptured = (dto: PrescriptionDTO) => {
    const medicineIds = dto.linked_medicines?.length
      ? dto.linked_medicines
      : cart.rxMedicineIds;
    cart.setPrescription(dto.id, medicineIds);
    setCaptureNew(false);
    toast("Prescription captured. Continue to payment.");
    router.push(portal("/pos/carts"));
  };

  const continueToCart = () => router.push(portal("/pos/carts"));

  return (
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1120px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
            Counter POS
          </p>
          <h1 className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
            Prescription required
          </h1>
          <p className="mt-1 text-sm text-muted">
            Capture the prescription photo or write a statement, then continue
            to the cart.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={portal("/pos/camera")}>
            <Button variant="secondary">Continue scanning</Button>
          </Link>
          <Button variant="ghost" onClick={continueToCart}>
            Scanned cart
          </Button>
        </div>
      </div>

      {!cart.hydrated ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted">
            Checking the scanned cart…
          </CardContent>
        </Card>
      ) : !cart.hasRxItems ? (
        <Card>
          <EmptyState
            title="No prescription needed"
            subtitle="There are no prescription-only medicines in this scanned cart."
            action={<Button onClick={continueToCart}>Go to scanned cart</Button>}
          />
        </Card>
      ) : existingCovered && !captureNew ? (
        <Card className="mx-auto max-w-[640px]">
          <CardHeader
            title="Prescription already captured"
            subtitle="This prescription covers every Rx item in the cart."
          />
          <CardContent className="space-y-4 py-5">
            <div className="flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/[0.08] px-4 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">
                <CheckIcon size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  Rx #{cart.prescription?.id} attached
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Covers: {rxItems.map((item) => item.name).join(", ")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" onClick={continueToCart}>
                Continue to cart
              </Button>
              <Button
                size="lg"
                variant="secondary"
                onClick={() => setCaptureNew(true)}
              >
                Capture a new prescription
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <RxCapturePanel
          rxItems={rxItems}
          onCaptured={handleCaptured}
          onKeepExisting={existingCovered ? () => setCaptureNew(false) : undefined}
        />
      )}
    </div>
  );
}
