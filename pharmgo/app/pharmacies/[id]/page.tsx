"use client";

// Pharmacy manage page (admin): details + subscription, gateway QR/link,
// staff seats, photo, medicines/stock entry points.

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { apiDelete, apiGet, apiPatch, errorMessage } from "@/lib/api";
import { subscriptionStatus } from "@/lib/subscription";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ChatIcon, PrinterIcon } from "@/components/ui/icons";
import { formatBusinessDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";

interface LoginQr {
  pharmacy_id: string;
  pharmacy_name: string;
  login_url: string;
  qr_svg: string | null;
}

function toDateInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export default function PharmacyManagePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);
  const [qr, setQr] = React.useState<LoginQr | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const imageInputRef = React.useRef<HTMLInputElement>(null);

  const [form, setForm] = React.useState({
    name: "",
    location: "",
    phone: "",
    licence_number: "",
    licence_expiry_date: "",
    subscription_start_at: "",
    subscription_end_at: "",
    subscription_bonus_days: "0",
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [detail, qrData] = await Promise.all([
        apiGet<Pharmacy>(`/api/admin/pharmacies/${params.id}/`, { bypassCache: true }),
        apiGet<LoginQr>(`/api/pharmacies/${params.id}/login-qr/`, {
          bypassCache: true,
        }).catch(() => null),
      ]);
      setPharmacy(detail);
      setQr(qrData);
      setForm({
        name: detail.name,
        location: detail.location,
        phone: detail.phone,
        licence_number: detail.licence_number,
        licence_expiry_date: toDateInput(detail.licence_expiry_date),
        subscription_start_at: toDateInput(detail.subscription.start_at),
        subscription_end_at: toDateInput(detail.subscription.end_at),
        subscription_bonus_days: String(detail.subscription.bonus_days),
      });
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const updated = await apiPatch<Pharmacy>(
        `/api/admin/pharmacies/${params.id}/`,
        {
          name: form.name.trim(),
          location: form.location.trim(),
          phone: form.phone.trim(),
          licence_number: form.licence_number.trim(),
          licence_expiry_date: form.licence_expiry_date || null,
          subscription_start_at: form.subscription_start_at || null,
          subscription_end_at: form.subscription_end_at || null,
          subscription_bonus_days: Number(form.subscription_bonus_days) || 0,
        },
      );
      setPharmacy(updated);
      toast("Pharmacy updated. Staff were notified of any subscription change.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch(`/api/admin/pharmacies/${params.id}/image/`, {
        method: "POST",
        credentials: "include",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("pharmgo_access_token") ?? ""}`,
        },
        body: fd,
      });
      if (!res.ok) throw new Error("Upload failed.");
      toast("Pharmacy photo updated.");
      await load();
    } catch {
      toast("Photo upload failed. Please retry.", "error");
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${pharmacy?.name}"? This needs no medicines or active staff.`)) return;
    try {
      await apiDelete(`/api/admin/pharmacies/${params.id}/`);
      toast("Pharmacy deleted.");
      router.push("/pharmacies");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const copyLink = async () => {
    if (!qr) return;
    try {
      await navigator.clipboard.writeText(qr.login_url);
      toast("Login link copied.");
    } catch {
      toast("Copy failed — select the link manually.", "error");
    }
  };

  const downloadQrImage = () => {
    if (!qr?.qr_svg) {
      toast("QR image unavailable right now.", "error");
      return;
    }
    const blob = new Blob([qr.qr_svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pharmacy-${params.id}-gateway-qr.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!pharmacy) {
    return (
      <Card className="border-danger/30">
        <CardContent className="py-10 text-center text-sm text-red-100">
          {error ?? "Pharmacy not found."}
        </CardContent>
      </Card>
    );
  }

  const status = subscriptionStatus({
    startAt: pharmacy.subscription.start_at
      ? new Date(pharmacy.subscription.start_at)
      : null,
    endAt: pharmacy.subscription.end_at
      ? new Date(pharmacy.subscription.end_at)
      : null,
    bonusDays: pharmacy.subscription.bonus_days,
  });

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title={pharmacy.name}
        description="Subscription window, gateway sign-in, seats, and branch details."
        actions={
          <>
            <Badge
              tone={status === "active" ? "success" : status === "ended" ? "danger" : "warning"}
            >
              {status === "active"
                ? "Subscribed"
                : status === "scheduled"
                  ? "Scheduled"
                  : status === "ended"
                    ? "Subscription ended"
                    : "No subscription"}
            </Badge>
            <Link href="/pharmacies">
              <Button variant="secondary">All pharmacies</Button>
            </Link>
          </>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <form onSubmit={save}>
            <Card>
              <CardHeader title="Pharmacy details & subscription" />
              <CardContent className="space-y-4 py-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Name">
                    <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required />
                  </Field>
                  <Field label="Phone">
                    <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
                  </Field>
                  <Field label="Location">
                    <Input value={form.location} onChange={(e) => set({ location: e.target.value })} />
                  </Field>
                  <Field label="Licence number">
                    <Input value={form.licence_number} onChange={(e) => set({ licence_number: e.target.value })} />
                  </Field>
                  <Field label="Licence expiry">
                    <Input type="date" value={form.licence_expiry_date} onChange={(e) => set({ licence_expiry_date: e.target.value })} />
                  </Field>
                </div>

                <div className="grid gap-4 border-t border-white/[0.07] pt-4 sm:grid-cols-3">
                  <Field label="Subscription start">
                    <Input type="date" value={form.subscription_start_at} onChange={(e) => set({ subscription_start_at: e.target.value })} />
                  </Field>
                  <Field label="Subscription end">
                    <Input type="date" value={form.subscription_end_at} onChange={(e) => set({ subscription_end_at: e.target.value })} />
                  </Field>
                  <Field label="Bonus days">
                    <Input type="number" min={0} value={form.subscription_bonus_days} onChange={(e) => set({ subscription_bonus_days: e.target.value })} />
                  </Field>
                </div>
                <p className="text-xs text-faint">
                  Staff sign in only inside this window (bonus days included).
                  Current window ends{" "}
                  {pharmacy.subscription.end_at
                    ? formatBusinessDate(pharmacy.subscription.end_at)
                    : "— not set —"}
                  .
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={saving}>Save changes</Button>
                  <Button type="button" variant="danger" onClick={() => void remove()}>
                    Delete pharmacy
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          <Card>
            <CardHeader title="Photo" subtitle="Shown on the picker and sign-in page." />
            <CardContent className="flex items-center gap-4 py-4">
              {pharmacy.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pharmacy.image_url} alt={pharmacy.name} className="h-24 w-24 rounded-2xl object-cover" />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-2xl bg-primary/10 font-display text-3xl font-bold text-primary">
                  {pharmacy.name.charAt(0)}
                </span>
              )}
              <div>
                <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void uploadImage(e)} />
                <Button variant="secondary" onClick={() => imageInputRef.current?.click()}>
                  Upload photo
                </Button>
                <p className="mt-2 text-xs text-faint">PNG, JPEG, WEBP or GIF up to 5 MB.</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Staff seats" subtitle="Active accounts count toward the caps." />
            <CardContent className="grid gap-3 py-4 sm:grid-cols-2">
              <div className="rounded-2xl bg-white/[0.03] px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-faint">Managers</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground">
                  {pharmacy.seats?.managers ?? 0}
                  <span className="text-base text-faint"> / {pharmacy.seats?.manager_limit ?? 2}</span>
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.03] px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-faint">Dispensers</p>
                <p className="mt-1 font-display text-2xl font-bold text-foreground">
                  {pharmacy.seats?.dispensers ?? 0}
                  <span className="text-base text-faint"> / {pharmacy.seats?.dispenser_limit ?? 3}</span>
                </p>
              </div>
              <Link href="/users" className="sm:col-span-2">
                <Button variant="secondary" className="w-full">Manage staff accounts</Button>
              </Link>
              <p className="text-xs text-faint sm:col-span-2">
                Signed in as {user?.username ?? "admin"}.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Gateway sign-in" subtitle="Print the QR for the counter or share the link." />
          <CardContent className="space-y-4 py-4">
            {qr?.qr_svg ? (
              <div
                className="barcode-paper mx-auto w-52 rounded-2xl bg-white p-3 [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: qr.qr_svg }}
              />
            ) : (
              <p className="rounded-2xl bg-white/[0.03] px-4 py-8 text-center text-sm text-muted">
                QR code unavailable — share the link below instead.
              </p>
            )}
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Sign-in link
              </p>
              <div className="flex gap-2">
                <Input value={qr?.login_url ?? ""} readOnly aria-label="Pharmacy sign-in link" />
                <Button variant="secondary" onClick={() => void copyLink()}>Copy</Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={downloadQrImage}>
                <PrinterIcon size={15} /> QR image
              </Button>
              <a
                href={qr ? `https://wa.me/?text=${encodeURIComponent(`Sign in to ${pharmacy.name} on PharmGo: ${qr.login_url}`)}` : "#"}
                target="_blank"
                rel="noreferrer"
              >
                <Button variant="secondary" className="w-full">
                  <ChatIcon size={15} /> WhatsApp
                </Button>
              </a>
            </div>
            <Link href={`/admin/management/${pharmacy.id}`} className="block">
              <Button variant="ghost" className="w-full">Manage medicines, categories & stock →</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
