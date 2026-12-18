"use client";

import * as React from "react";
import Image from "next/image";
import { apiGet, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ChatIcon, PrinterIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { buildGatewayCardSvg } from "@/lib/gateway-card";

interface LoginQr {
  pharmacy_id: string;
  pharmacy_name: string;
  login_url: string;
  qr_svg: string | null;
}

interface PharmacyDetail {
  id: string;
  name: string;
  location: string;
  phone: string;
  image_available: boolean;
  image_url: string | null;
}

/** Fetch an authenticated image and inline it as a data URL. */
async function imageToDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Rasterize the card SVG onto a canvas and encode it as a JPG blob. */
async function svgToJpegBlob(
  svg: string,
  width: number,
  height: number,
): Promise<Blob | null> {
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml" }),
  );
  try {
    const img = document.createElement("img");
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () =>
        reject(new Error("Could not render the gateway card."));
      img.src = url;
    });
    const scale = 2; // sharp text and QR modules in the exported JPG
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no transparency; the card is white-backed.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Gateway card: "Scan Here" QR to the pharmacy sign-in link + share tools. */
export function StoreGateway({
  pharmacyId,
  compact = false,
}: {
  pharmacyId: string;
  compact?: boolean;
}) {
  const toast = useToast();
  const [qr, setQr] = React.useState<LoginQr | null>(null);
  const [pharmacy, setPharmacy] = React.useState<PharmacyDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<LoginQr>(`/api/pharmacies/${pharmacyId}/login-qr/`, {
      bypassCache: true,
    })
      .then((d) => {
        if (!cancelled) setQr(d);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [pharmacyId]);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<PharmacyDetail>(`/api/pharmacies/${pharmacyId}`, {
      bypassCache: true,
    })
      .then((d) => {
        if (!cancelled) setPharmacy(d);
      })
      .catch(() => {
        // The pharmacy detail is decorative; ignore lookup failures.
      });
    return () => {
      cancelled = true;
    };
  }, [pharmacyId]);

  const pharmacyImageUrl = pharmacy?.image_url ?? null;

  const copyLink = async () => {
    if (!qr) return;
    try {
      await navigator.clipboard.writeText(qr.login_url);
      toast("Sign-in link copied.");
    } catch {
      toast("Copy failed — select the link manually.", "error");
    }
  };

  const downloadQr = async () => {
    if (!qr?.qr_svg) {
      toast("QR image unavailable right now.", "error");
      return;
    }
    // Export the whole gateway card as a JPG, matching the on-screen card.
    const imageDataUrl = pharmacyImageUrl
      ? await imageToDataUrl(pharmacyImageUrl)
      : null;
    const card = buildGatewayCardSvg({
      pharmacyName: pharmacy?.name ?? qr.pharmacy_name,
      locationLine: [pharmacy?.location, pharmacy?.phone]
        .filter(Boolean)
        .join(" · "),
      loginUrl: qr.login_url,
      qrSvg: qr.qr_svg,
      imageDataUrl,
    });
    const blob = await svgToJpegBlob(card.svg, card.width, card.height).catch(
      () => null,
    );
    if (!blob) {
      toast("Could not build the gateway card image.", "error");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pharmacy-${pharmacyId}-gateway-card.jpg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Card>
      <CardHeader
        title="Gateway sign-in"
        subtitle="Print this QR for the pharmacy counter — staff scan to open your sign-in page."
        compact={compact}
      />
      <CardContent
        compact={compact}
        className={compact ? "space-y-3" : "space-y-4 py-4"}
      >
        {pharmacyImageUrl ? (
          <div className="flex justify-center">
            <Image
              src={pharmacyImageUrl}
              alt={pharmacy?.name ?? qr?.pharmacy_name ?? "Pharmacy"}
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl object-cover"
            />
          </div>
        ) : null}
        {pharmacy ? (
          <div className="space-y-0.5 text-center">
            <p className="text-sm font-semibold">{pharmacy.name}</p>
            {pharmacy.location || pharmacy.phone ? (
              <p className="text-xs text-muted">
                {[pharmacy.location, pharmacy.phone]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? (
          <p className="text-sm text-warning">{error}</p>
        ) : qr?.qr_svg ? (
          <div
            className={`barcode-paper mx-auto ${compact ? "w-44" : "w-52"} rounded-2xl bg-white p-3 [&>svg]:h-auto [&>svg]:w-full`}
            dangerouslySetInnerHTML={{ __html: qr.qr_svg }}
          />
        ) : (
          <p className="rounded-2xl bg-white/[0.03] px-4 py-8 text-center text-sm text-muted">
            Loading QR…
          </p>
        )}
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            Sign-in link
          </p>
          <div className="flex gap-2">
            <Input value={qr?.login_url ?? ""} readOnly aria-label="Pharmacy sign-in link" />
            <Button variant="secondary" onClick={() => void copyLink()}>
              Copy
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => void downloadQr()}>
            <PrinterIcon size={15} /> QR image
          </Button>
          <a
            href={
              qr
                ? `https://wa.me/?text=${encodeURIComponent(
                    `Sign in to ${qr.pharmacy_name} on PharmGo: ${qr.login_url}`,
                  )}`
                : "#"
            }
            target="_blank"
            rel="noreferrer"
          >
            <Button variant="secondary" className="w-full">
              <ChatIcon size={15} /> WhatsApp
            </Button>
          </a>
        </div>
      </CardContent>
    </Card>
  );
}
