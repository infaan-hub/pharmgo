"use client";

// Prescription scan viewer: the uploaded scan plus the full prescription
// record, opened from the "View scan" button on the prescriptions queue.

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { apiGet, errorMessage } from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { SkeletonText } from "@/components/ui/skeleton";
import { formatBusinessDateTime } from "@/lib/format";
import type { PrescriptionDTO } from "@/types/api";

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.06] py-2 text-sm last:border-b-0">
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-faint">
        {label}
      </span>
      <span className="min-w-0 text-right text-foreground">{children}</span>
    </div>
  );
}

export default function PrescriptionImagePage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const id = params?.id;

  // Stay inside whichever portal opened the viewer (/admin, /manager, …).
  const backHref = React.useMemo(() => {
    const marker = "/prescriptions/image/";
    const idx = pathname.indexOf(marker);
    return idx >= 0 ? `${pathname.slice(0, idx)}/prescriptions` : "/prescriptions";
  }, [pathname]);

  const [rx, setRx] = React.useState<PrescriptionDTO | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    apiGet<PrescriptionDTO>(`/api/prescriptions/${id}`, { bypassCache: true })
      .then((d) => {
        if (!cancelled) {
          setRx(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-5">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon size={16} />
        Back to prescriptions
      </Link>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title={rx ? `Scan · Rx #${rx.id}` : "Prescription scan"}
            subtitle="The uploaded prescription image."
          />
          <CardContent className="py-4">
            {loading ? (
              <SkeletonText className="h-[420px]" />
            ) : rx?.image_url ? (
              // The scan endpoint is session-cookie protected, so the
              // next/image server-side optimizer cannot fetch it.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rx.image_url}
                alt={
                  rx.patient_name
                    ? `Prescription scan for ${rx.patient_name}`
                    : `Prescription ${rx.id} scan`
                }
                decoding="async"
                className="mx-auto max-h-[75vh] w-full rounded-xl object-contain"
              />
            ) : (
              <p className="rounded-xl bg-white/[0.03] px-4 py-10 text-center text-sm text-muted">
                No scan was uploaded for this prescription.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Prescription details" />
          <CardContent className="py-4">
            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <SkeletonText key={i} className="h-6" />
                ))}
              </div>
            ) : error ? (
              <p className="text-sm text-warning">{error}</p>
            ) : rx ? (
              <div className="space-y-1">
                <DetailRow label="Status">
                  <StatusBadge status={rx.status} />
                </DetailRow>
                <DetailRow label="Patient">
                  {rx.patient_name || "Not provided"}
                </DetailRow>
                <DetailRow label="Phone">
                  {rx.patient_phone || "Not provided"}
                </DetailRow>
                <DetailRow label="Uploaded by">{rx.uploaded_by_name}</DetailRow>
                <DetailRow label="Uploaded">
                  {formatBusinessDateTime(rx.created_at)}
                </DetailRow>
                <DetailRow label="Updated">
                  {formatBusinessDateTime(rx.updated_at)}
                </DetailRow>
                <DetailRow label="Linked medicines">
                  {rx.linked_medicine_names.length > 0 ? (
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {rx.linked_medicine_names.map((name) => (
                        <Badge key={name} tone="primary">
                          {name}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    "None"
                  )}
                </DetailRow>
                <DetailRow label="Pharmacist note">
                  {rx.pharmacist_notes || "None"}
                </DetailRow>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
