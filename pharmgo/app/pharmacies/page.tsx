"use client";

// Pharmacy registry (admin): create branches, set subscriptions,
// open the gateway/manage view per pharmacy.

import * as React from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/auth-provider";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { subscriptionStatus } from "@/lib/subscription";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { PlusIcon, ArrowRightIcon } from "@/components/ui/icons";
import { formatBusinessDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";

export default function PharmaciesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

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
  const [creating, setCreating] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const rows = await apiGet<Pharmacy[]>("/api/admin/pharmacies/", {
        bypassCache: true,
      });
      setPharmacies(Array.isArray(rows) ? rows : []);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      await apiPost("/api/admin/pharmacies/", {
        name: form.name.trim(),
        location: form.location.trim(),
        phone: form.phone.trim(),
        licence_number: form.licence_number.trim() || undefined,
        licence_expiry_date: form.licence_expiry_date || undefined,
        subscription_start_at: form.subscription_start_at || undefined,
        subscription_end_at: form.subscription_end_at || undefined,
        subscription_bonus_days: Number(form.subscription_bonus_days) || 0,
      });
      toast("Pharmacy created. Set its staff accounts from Users.");
      setForm({
        name: "",
        location: "",
        phone: "",
        licence_number: "",
        licence_expiry_date: "",
        subscription_start_at: "",
        subscription_end_at: "",
        subscription_bonus_days: "0",
      });
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setCreating(false);
    }
  };

  const statusBadge = (p: Pharmacy) => {
    const status = subscriptionStatus({
      startAt: p.subscription.start_at ? new Date(p.subscription.start_at) : null,
      endAt: p.subscription.end_at ? new Date(p.subscription.end_at) : null,
      bonusDays: p.subscription.bonus_days,
    });
    if (status === "active") return <Badge tone="success">Subscribed</Badge>;
    if (status === "scheduled") return <Badge tone="warning">Scheduled</Badge>;
    if (status === "ended") return <Badge tone="danger">Subscription ended</Badge>;
    return <Badge tone="warning">No subscription</Badge>;
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Pharmacies"
        description="Every branch: subscription-gated staff access, its own medicines/stock/sales, and a QR gateway sign-in link."
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <Card className="mb-4">
        <CardHeader title="Register pharmacy" subtitle="Staff sign-in stays blocked until a subscription window is set." />
        <CardContent className="py-4">
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Pharmacy name *">
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} required placeholder="PharmGo — Stone Town" />
            </Field>
            <Field label="Location">
              <Input value={form.location} onChange={(e) => set({ location: e.target.value })} placeholder="Stone Town, Zanzibar" />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+255 …" />
            </Field>
            <Field label="Licence number">
              <Input value={form.licence_number} onChange={(e) => set({ licence_number: e.target.value })} placeholder="PPB licence no." />
            </Field>
            <Field label="Licence expiry">
              <Input type="date" value={form.licence_expiry_date} onChange={(e) => set({ licence_expiry_date: e.target.value })} />
            </Field>
            <Field label="Subscription start">
              <Input type="date" value={form.subscription_start_at} onChange={(e) => set({ subscription_start_at: e.target.value })} />
            </Field>
            <Field label="Subscription end">
              <Input type="date" value={form.subscription_end_at} onChange={(e) => set({ subscription_end_at: e.target.value })} />
            </Field>
            <Field label="Bonus days">
              <Input type="number" min={0} value={form.subscription_bonus_days} onChange={(e) => set({ subscription_bonus_days: e.target.value })} />
            </Field>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <Button type="submit" loading={creating}>
                <PlusIcon size={16} /> Register pharmacy
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonText key={i} className="h-44" />
          ))}
        </div>
      ) : pharmacies.length === 0 ? (
        <Card>
          <EmptyState title="No pharmacies yet" subtitle="Register the first branch above, then create its manager and dispenser accounts." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pharmacies.map((p) => (
            <Link
              key={p.id}
              href={`/pharmacies/${p.id}`}
              className="group overflow-hidden rounded-3xl border border-white/[0.08] bg-card transition hover:border-primary/40"
            >
              <div className="relative h-36 bg-card-alt">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                ) : (
                  <div className="flex h-full items-center justify-center font-display text-4xl font-bold text-faint">
                    {p.name.charAt(0)}
                  </div>
                )}
                <span className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur group-hover:bg-primary">
                  <ArrowRightIcon size={17} />
                </span>
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 truncate font-display text-lg font-semibold text-foreground">{p.name}</h2>
                  {statusBadge(p)}
                </div>
                <p className="mt-1 truncate text-sm text-muted">{p.location || "No location on file"}</p>
                <p className="mt-0.5 text-xs text-faint">
                  {p.phone || "No phone"}
                  {p.subscription.end_at
                    ? ` · subscribed to ${formatBusinessDate(p.subscription.end_at)}`
                    : ""}
                </p>
                {p.seats ? (
                  <p className="mt-3 text-xs text-muted">
                    Managers {p.seats.managers}/{p.seats.manager_limit} · Dispensers{" "}
                    {p.seats.dispensers}/{p.seats.dispenser_limit}
                  </p>
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      )}

      <p className="mt-4 text-xs text-faint">
        Signed in as {user?.username ?? "admin"} — platform administration.
      </p>
    </div>
  );
}
