"use client";

// Admin pharmacy detail: details + photo, staff subscription, staff
// roster with add-account form, gateway card, delete.

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { SkeletonText } from "@/components/ui/skeleton";
import { BuildingIcon } from "@/components/ui/icons";
import {
  effectiveSubscriptionEnd,
  subscriptionStatus,
} from "@/lib/subscription";
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiUpload,
  errorMessage,
} from "@/lib/api";
import { formatBusinessDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/auth/roles";
import { StoreGateway } from "@/components/store/store-gateway";
import { useToast } from "@/components/ui/toast";
import type { Paginated, Pharmacy, StaffUser } from "@/types/api";
import { IMAGE_ACCEPT, validateImageFile } from "@/lib/image-upload";

function toDateInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export default function PharmacyManagePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();

  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);
  const [roster, setRoster] = React.useState<StaffUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [editName, setEditName] = React.useState("");
  const [editLocation, setEditLocation] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editLicence, setEditLicence] = React.useState("");
  const [editLicenceExpiry, setEditLicenceExpiry] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [editError, setEditError] = React.useState<string | null>(null);

  const [subStart, setSubStart] = React.useState("");
  const [subEnd, setSubEnd] = React.useState("");
  const [subBonus, setSubBonus] = React.useState("0");
  const [subSaving, setSubSaving] = React.useState(false);
  const [subError, setSubError] = React.useState<string | null>(null);

  const [staffForm, setStaffForm] = React.useState({
    full_name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    role: "dispenser",
  });
  const [staffBusy, setStaffBusy] = React.useState(false);
  const imageInputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [detail, users] = await Promise.all([
        apiGet<Pharmacy>(`/api/admin/pharmacies/${params.id}/`, {
          bypassCache: true,
        }),
        apiGet<Paginated<StaffUser>>(
          `/api/users/?pharmacy_id=${params.id}&page_size=100`,
          { bypassCache: true },
        ).catch(() => ({ results: [] as StaffUser[] }) as Paginated<StaffUser>),
      ]);
      setPharmacy(detail);
      setRoster(users.results ?? []);
      setEditName(detail.name);
      setEditLocation(detail.location);
      setEditPhone(detail.phone);
      setEditLicence(detail.licence_number);
      setEditLicenceExpiry(toDateInput(detail.licence_expiry_date));
      setSubStart(toDateInput(detail.subscription.start_at));
      setSubEnd(toDateInput(detail.subscription.end_at));
      setSubBonus(String(detail.subscription.bonus_days));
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

  const saveDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setEditError(null);
    try {
      const updated = await apiPatch<Pharmacy>(
        `/api/admin/pharmacies/${params.id}/`,
        {
          name: editName.trim(),
          location: editLocation.trim(),
          phone: editPhone.trim(),
          licence_number: editLicence.trim(),
          licence_expiry_date: editLicenceExpiry || null,
        },
      );
      setPharmacy(updated);
      toast("Pharmacy details saved.");
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveSubscription = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubSaving(true);
    setSubError(null);
    try {
      const updated = await apiPatch<Pharmacy>(
        `/api/admin/pharmacies/${params.id}/`,
        {
          subscription_start_at: subStart || null,
          subscription_end_at: subEnd || null,
          subscription_bonus_days: Number(subBonus) || 0,
        },
      );
      setPharmacy(updated);
      toast("Subscription window saved — pharmacy staff were notified.");
    } catch (err) {
      setSubError(errorMessage(err));
    } finally {
      setSubSaving(false);
    }
  };

  const uploadImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const input = event.currentTarget;
    const problem = validateImageFile(file);
    if (problem) {
      toast(problem, "error");
      input.value = "";
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    try {
      await apiUpload(`/api/admin/pharmacies/${params.id}/image/`, fd);
      toast("Pharmacy photo updated.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      input.value = "";
    }
  };

  const patchStaff = async (id: string, patch: Record<string, unknown>, message: string) => {
    try {
      await apiPatch(`/api/users/${id}/`, patch);
      toast(message);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const deleteStaff = async (id: string, name: string) => {
    if (!window.confirm(`Delete account for ${name}?`)) return;
    try {
      await apiDelete(`/api/users/${id}/`);
      toast("Account deleted.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const addStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    setStaffBusy(true);
    try {
      await apiPost("/api/users/", {
        ...staffForm,
        full_name: staffForm.full_name.trim(),
        username: staffForm.username.trim().toLowerCase(),
        email: staffForm.email.trim(),
        phone: staffForm.phone.trim(),
        pharmacy_id: params.id,
      });
      toast("Staff account created for this pharmacy.");
      setStaffForm({
        full_name: "",
        username: "",
        email: "",
        phone: "",
        password: "",
        role: "dispenser",
      });
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setStaffBusy(false);
    }
  };

  const remove = async () => {
    if (
      !window.confirm(
        `Delete pharmacy "${pharmacy?.name}"? Pharmacies with medicines or active staff cannot be deleted.`,
      )
    ) {
      return;
    }
    try {
      await apiDelete(`/api/admin/pharmacies/${params.id}/`);
      toast("Pharmacy deleted.");
      router.push("/pharmacies");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  if (loading && !pharmacy) {
    return (
      <div className="mx-auto w-full max-w-[1000px] space-y-4">
        <SkeletonText lines={2} className="w-1/3" />
        <SkeletonText lines={8} />
      </div>
    );
  }

  if (!pharmacy) {
    return (
      <div className="mx-auto w-full max-w-[1000px] space-y-5">
        <PageHeader title="Pharmacy" description="Registered pharmacy details." />
        <EmptyState
          title="Pharmacy unavailable"
          description={error ?? "This pharmacy could not be found."}
          action={
            <Link href="/pharmacies">
              <Button variant="secondary">Back to pharmacies</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const subscriptionWindow = {
    startAt: pharmacy.subscription.start_at
      ? new Date(pharmacy.subscription.start_at)
      : null,
    endAt: pharmacy.subscription.end_at
      ? new Date(pharmacy.subscription.end_at)
      : null,
    bonusDays: pharmacy.subscription.bonus_days,
  };
  const subStatus = subscriptionStatus(subscriptionWindow);
  const subEffectiveEnd = effectiveSubscriptionEnd(
    subscriptionWindow.endAt,
    subscriptionWindow.bonusDays,
  );
  const subDaysLeft = subEffectiveEnd
    ? Math.ceil((subEffectiveEnd.getTime() - Date.now()) / 86_400_000)
    : null;
  const subStatusLabel =
    subStatus === "active"
      ? "Active"
      : subStatus === "scheduled"
        ? "Not started"
        : subStatus === "ended"
          ? "Ended"
          : "Not set";
  const subTone =
    subStatus === "active"
      ? "success"
      : subStatus === "scheduled"
        ? "primary"
        : subStatus === "ended"
          ? "danger"
          : "neutral";

  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6">
      <PageHeader
        title={pharmacy.name}
        description={`${pharmacy.location} · ${pharmacy.phone}`}
        actions={
          <Link href="/pharmacies">
            <Button size="sm" variant="secondary">
              All pharmacies
            </Button>
          </Link>
        }
      />

      <Card className="overflow-hidden">
        {pharmacy.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pharmacy.image_url}
            alt={pharmacy.name}
            className="h-52 w-full object-cover"
          />
        ) : (
          <div className="flex h-40 items-center justify-center bg-surface-subtle text-muted">
            <BuildingIcon size={56} />
          </div>
        )}
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="neutral">
              Managers {pharmacy.seats?.managers ?? 0}/
              {pharmacy.seats?.manager_limit ?? 2}
            </Badge>
            <Badge tone="neutral">
              Dispensers {pharmacy.seats?.dispensers ?? 0}/
              {pharmacy.seats?.dispenser_limit ?? 3}
            </Badge>
          </div>

          <form
            onSubmit={saveDetails}
            className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-3"
          >
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} aria-label="Pharmacy name" required />
            <Input value={editLocation} onChange={(e) => setEditLocation(e.target.value)} aria-label="Location" required />
            <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} aria-label="Phone number" required />
            <Input value={editLicence} onChange={(e) => setEditLicence(e.target.value)} aria-label="Licence number" placeholder="Licence number" />
            <Input type="date" value={editLicenceExpiry} onChange={(e) => setEditLicenceExpiry(e.target.value)} aria-label="Licence expiry" />
            <div className="flex items-center gap-3">
              <input ref={imageInputRef} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => void uploadImage(e)} />
              <Button type="button" size="sm" variant="secondary" onClick={() => imageInputRef.current?.click()}>
                Change photo
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
              <Button type="submit" size="sm" loading={saving}>
                Save details
              </Button>
              {editError ? (
                <p role="alert" className="text-sm text-danger">
                  {editError}
                </p>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Staff subscription" />
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={subTone as never}>{subStatusLabel}</Badge>
            {subEffectiveEnd ? (
              <span className="text-sm text-muted">
                Access until {formatBusinessDateTime(subEffectiveEnd)}
                {pharmacy.subscription.bonus_days > 0
                  ? ` (includes ${pharmacy.subscription.bonus_days} bonus day(s))`
                  : ""}
                {subStatus === "active" && subDaysLeft !== null
                  ? ` · ${subDaysLeft} day(s) left`
                  : ""}
              </span>
            ) : null}
            {subStatus === "not-set" ? (
              <span className="text-sm text-muted">
                No window set — managers and dispensers cannot sign in until a
                subscription is set here.
              </span>
            ) : null}
            {subStatus === "scheduled" && subscriptionWindow.startAt ? (
              <span className="text-sm text-muted">
                Starts {formatBusinessDateTime(subscriptionWindow.startAt)}
              </span>
            ) : null}
          </div>

          <form
            onSubmit={saveSubscription}
            className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-3"
          >
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-muted">Subscription start</span>
              <Input type="date" value={subStart} onChange={(e) => setSubStart(e.target.value)} aria-label="Subscription start date" required />
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-muted">Subscription end</span>
              <Input type="date" value={subEnd} onChange={(e) => setSubEnd(e.target.value)} aria-label="Subscription end date" required />
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-muted">Bonus days (offer)</span>
              <Input type="number" min={0} max={3650} step={1} value={subBonus} onChange={(e) => setSubBonus(e.target.value)} aria-label="Bonus days after subscription end" />
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
              <Button type="submit" size="sm" loading={subSaving}>
                Save subscription
              </Button>
              {subError ? (
                <p role="alert" className="text-sm text-danger">
                  {subError}
                </p>
              ) : null}
              <Button type="button" size="sm" variant="danger" className="ml-auto" onClick={() => void remove()}>
                Delete pharmacy
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Staff roster" subtitle="Accounts assigned to this pharmacy." />
        <CardContent className="space-y-4">
          {roster.length === 0 ? (
            <p className="py-2 text-sm text-muted">
              No staff accounts yet — add the first manager or dispenser below.
            </p>
          ) : (
            <ul className="divide-y divide-border/70">
              {roster.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {u.full_name || u.username}
                      <span className="text-xs font-normal text-muted"> · @{u.username}</span>
                    </p>
                    <p className="truncate text-xs text-muted">
                      {u.email} · {u.phone}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">{roleLabel(u.role)}</Badge>
                    {u.locked ? (
                      <Badge tone="danger">Locked</Badge>
                    ) : u.is_active ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge>Disabled</Badge>
                    )}
                    {u.locked ? (
                      <Button size="sm" variant="ghost" onClick={() => void patchStaff(u.id, { locked: false }, "Account unblocked.")}>
                        Unblock
                      </Button>
                    ) : null}
                    {u.is_active ? (
                      <Button size="sm" variant="ghost" onClick={() => void patchStaff(u.id, { is_active: false }, "Account disabled.")}>
                        Disable
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => void patchStaff(u.id, { is_active: true }, "Account enabled.")}>
                        Enable
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => void deleteStaff(u.id, u.full_name || u.username)}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={addStaff} className="space-y-3 border-t border-border/70 pt-4">
            <p className="text-sm font-medium text-foreground">Add staff account</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name" labelTone="muted">
                <Input value={staffForm.full_name} onChange={(e) => setStaffForm((p) => ({ ...p, full_name: e.target.value }))} required placeholder="Fatma Ali" />
              </Field>
              <Field label="Username" labelTone="muted">
                <Input value={staffForm.username} onChange={(e) => setStaffForm((p) => ({ ...p, username: e.target.value }))} required placeholder="fatma.manager" />
              </Field>
              <Field label="Email" labelTone="muted">
                <Input type="email" value={staffForm.email} onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))} required />
              </Field>
              <Field label="Phone" labelTone="muted">
                <Input value={staffForm.phone} onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))} required />
              </Field>
              <Field label="Temporary password" labelTone="muted">
                <Input type="password" value={staffForm.password} onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))} required autoComplete="new-password" />
              </Field>
              <Field label="Role" labelTone="muted">
                <Select value={staffForm.role} onChange={(e) => setStaffForm((p) => ({ ...p, role: e.target.value }))}>
                  <option value="dispenser">Dispenser</option>
                  <option value="manager">Pharmacy Manager</option>
                  <option value="viewer">Viewer (cannot sign in)</option>
                </Select>
              </Field>
            </div>
            <Button type="submit" size="sm" loading={staffBusy}>
              Add staff account
            </Button>
          </form>
        </CardContent>
      </Card>

      <StoreGateway pharmacyId={pharmacy.id} />
    </div>
  );
}
