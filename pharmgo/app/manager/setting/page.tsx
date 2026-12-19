"use client";

// Pharmacy manager's own-pharmacy settings: contact details + photo,
// subscription window, staff roster, gateway card. Name is admin-only.

import * as React from "react";
import { apiGet, apiPatch, apiUpload, errorMessage } from "@/lib/api";
import { subscriptionStatus } from "@/lib/subscription";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { formatBusinessDate } from "@/lib/format";
import { roleLabel } from "@/lib/auth/roles";
import { StoreGateway } from "@/components/store/store-gateway";
import { useToast } from "@/components/ui/toast";
import {
  appendImageFile,
  IMAGE_ACCEPT,
} from "@/lib/image-upload";
import type { Pharmacy, StaffUser } from "@/types/api";

export default function ManagerSettingPage() {
  const toast = useToast();
  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);
  const [roster, setRoster] = React.useState<StaffUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({ phone: "", location: "" });
  const imageInputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [detail, accounts] = await Promise.all([
        apiGet<Pharmacy>("/api/pharmacies/me/", { bypassCache: true }),
        apiGet<{ results: StaffUser[] }>("/api/pharmacies/me/accounts/", {
          bypassCache: true,
        }).catch(() => ({ results: [] as StaffUser[] })),
      ]);
      setPharmacy(detail);
      setRoster(accounts.results ?? []);
      setForm({ phone: detail.phone, location: detail.location });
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

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const updated = await apiPatch<Pharmacy>("/api/pharmacies/me/", {
        phone: form.phone.trim(),
        location: form.location.trim(),
      });
      setPharmacy(updated);
      toast("Pharmacy details updated.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const input = event.currentTarget;
    try {
      const fd = new FormData();
      await appendImageFile(fd, file);
      await apiUpload("/api/pharmacies/me/image/", fd);
      toast("Pharmacy photo updated.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      input.value = "";
    }
  };

  const removeImage = async () => {
    try {
      const res = await fetch("/api/pharmacies/me/image/", {
        method: "DELETE",
        credentials: "include",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("pharmgo_access_token") ?? ""}`,
        },
      });
      if (!res.ok) throw new Error("Removal failed.");
      toast("Pharmacy photo removed.");
      await load();
    } catch {
      toast("Photo removal failed. Please retry.", "error");
    }
  };

  if (loading) {
    return (
      <div className="mobile-zoom-panel mx-auto w-full max-w-[1200px] space-y-3 sm:space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!pharmacy) {
    return (
      <div className="mobile-zoom-panel mx-auto w-full max-w-[1200px]">
        <Card className="border-danger/30">
          <CardContent compact className="text-center text-sm text-red-100">
            {error ?? "No pharmacy assigned to this account."}
          </CardContent>
        </Card>
      </div>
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
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1200px] space-y-3 sm:space-y-4">
      <PageHeader
        eyebrow="Pharmacy Manager"
        title="Pharmacy settings"
        description="Your branch's public details, subscription, staff, and gateway sign-in."
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_320px] sm:gap-4">
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <Card>
            <CardHeader
              title={pharmacy.name}
              subtitle="Name changes are administrator-only."
              compact
              action={
                <Badge tone={status === "active" ? "success" : status === "ended" ? "danger" : "warning"}>
                  {status === "active" ? "Subscribed" : status === "ended" ? "Subscription ended" : status === "scheduled" ? "Scheduled" : "No subscription"}
                </Badge>
              }
            />
            <CardContent compact>
              <form onSubmit={save} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Phone">
                    <Input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
                  </Field>
                  <Field label="Location">
                    <Input value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} />
                  </Field>
                </div>
                <Button type="submit" loading={saving}>Save details</Button>
              </form>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.07] pt-4">
                {pharmacy.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pharmacy.image_url} alt={pharmacy.name} decoding="async" className="h-24 w-24 rounded-2xl object-cover" />
                ) : (
                  <span className="flex h-24 w-24 items-center justify-center rounded-2xl bg-primary/10 font-display text-3xl font-bold text-primary">
                    {pharmacy.name.charAt(0)}
                  </span>
                )}
                <div className="flex flex-wrap gap-2">
                  <input ref={imageInputRef} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => void uploadImage(e)} />
                  <Button variant="secondary" onClick={() => imageInputRef.current?.click()}>
                    Change photo
                  </Button>
                  {pharmacy.image_available ? (
                    <Button variant="ghost" onClick={() => void removeImage()}>
                      Remove photo
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Subscription" subtitle="Admin-managed access window for this pharmacy's staff." compact />
            <CardContent compact className="grid gap-2.5 text-sm sm:grid-cols-3">
              <div>
                <p className="text-faint">Status</p>
                <p className="mt-1 font-semibold capitalize text-foreground">{status}</p>
              </div>
              <div>
                <p className="text-faint">Window</p>
                <p className="mt-1 font-medium text-foreground">
                  {formatBusinessDate(pharmacy.subscription.start_at)} →{" "}
                  {formatBusinessDate(pharmacy.subscription.end_at)}
                </p>
              </div>
              <div>
                <p className="text-faint">Bonus days</p>
                <p className="mt-1 font-semibold text-foreground">{pharmacy.subscription.bonus_days}</p>
              </div>
              {pharmacy.licence_number ? (
                <p className="text-xs text-faint sm:col-span-3">
                  Licence {pharmacy.licence_number}
                  {pharmacy.licence_expiry_date
                    ? ` · expires ${formatBusinessDate(pharmacy.licence_expiry_date)}`
                    : ""}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Pharmacy staff" subtitle="Read-only — administrators manage accounts." compact />
            {roster.length === 0 ? (
              <CardContent compact className="text-center text-sm text-muted">No staff accounts yet.</CardContent>
            ) : (
              <Table>
                <TableHead>
                  <Th>Name</Th><Th>Role</Th><Th>Phone</Th><Th>Status</Th>
                </TableHead>
                <tbody>
                  {roster.map((u) => (
                    <TableRow key={u.id}>
                      <Td>
                        <span className="font-medium text-foreground">{u.full_name || u.username}</span>
                        <span className="block text-xs text-faint">@{u.username}</span>
                      </Td>
                      <Td><Badge>{roleLabel(u.role)}</Badge></Td>
                      <Td>{u.phone}</Td>
                      <Td>
                        {u.locked ? (
                          <Badge tone="danger">Locked</Badge>
                        ) : u.is_active ? (
                          <Badge tone="success">Active</Badge>
                        ) : (
                          <Badge>Disabled</Badge>
                        )}
                      </Td>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <StoreGateway pharmacyId={pharmacy.id} compact />
      </div>
    </div>
  );
}
