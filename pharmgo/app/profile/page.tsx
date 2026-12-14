"use client";

// Profile & password management.

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { apiPatch, changePasswordRequest, errorMessage, fetchMe } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { roleLabel } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";

export default function ProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const toast = useToast();
  const [form, setForm] = React.useState({
    full_name: "",
    phone: "",
    address: "",
  });
  const [passwords, setPasswords] = React.useState({
    current: "",
    next: "",
    confirm: "",
  });
  const [saving, setSaving] = React.useState(false);
  const [changing, setChanging] = React.useState(false);
  const photoRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name ?? "",
        phone: user.phone ?? "",
        address: user.address ?? "",
      });
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await apiPatch("/api/auth/me/", {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      await refreshUser();
      toast("Profile updated.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwords.next !== passwords.confirm) {
      toast("New passwords do not match.", "error");
      return;
    }
    setChanging(true);
    try {
      await changePasswordRequest({
        current_password: passwords.current,
        new_password: passwords.next,
        new_password_confirm: passwords.confirm,
      });
      toast("Password changed.");
      setPasswords({ current: "", next: "", confirm: "" });
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setChanging(false);
    }
  };

  const uploadPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/auth/me/image/", {
        method: "POST",
        credentials: "include",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("pharmgo_access_token") ?? ""}`,
        },
        body: fd,
      });
      if (!res.ok) throw new Error("Upload failed.");
      await fetchMe().catch(() => undefined);
      await refreshUser();
      toast("Profile photo updated.");
    } catch {
      toast("Photo upload failed. Please retry.", "error");
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Your PharmGo staff account, photo, and password."
      />

      <div className="space-y-4">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 py-5">
            {user.profile_image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.profile_image_url} alt="" className="h-20 w-20 rounded-3xl object-cover" />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-primary font-display text-3xl font-bold text-white">
                {(user.full_name || user.username).charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xl font-semibold text-foreground">
                {user.full_name || user.username}
              </p>
              <p className="truncate text-sm text-muted">
                @{user.username} · {user.email}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone="primary">{roleLabel(user.role)}</Badge>
                <Badge tone={user.is_active ? "success" : "danger"}>
                  {user.is_active ? "Active" : "Disabled"}
                </Badge>
                {user.pharmacy_id ? (
                  <Badge>Pharmacy #{user.pharmacy_id}</Badge>
                ) : null}
              </div>
            </div>
            <div>
              <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => void uploadPhoto(e)} />
              <Button variant="secondary" onClick={() => photoRef.current?.click()}>
                Change photo
              </Button>
            </div>
          </CardContent>
        </Card>

        <form onSubmit={saveProfile}>
          <Card>
            <CardHeader title="Personal details" />
            <CardContent className="grid gap-4 py-5 sm:grid-cols-2">
              <Field label="Full name">
                <Input value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} />
              </Field>
              <Field label="Phone">
                <Input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
              </Field>
              <Field label="Address" className="sm:col-span-2">
                <Input value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} />
              </Field>
              <div className="sm:col-span-2">
                <Button type="submit" loading={saving}>Save profile</Button>
              </div>
            </CardContent>
          </Card>
        </form>

        <form onSubmit={changePassword}>
          <Card>
            <CardHeader title="Change password" subtitle="You will stay signed in on this device." />
            <CardContent className="grid gap-4 py-5 sm:grid-cols-3">
              <Field label="Current password">
                <Input type="password" value={passwords.current} onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))} required autoComplete="current-password" />
              </Field>
              <Field label="New password">
                <Input type="password" value={passwords.next} onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))} required autoComplete="new-password" />
              </Field>
              <Field label="Confirm new password">
                <Input type="password" value={passwords.confirm} onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))} required autoComplete="new-password" />
              </Field>
              <div className="sm:col-span-3">
                <Button type="submit" loading={changing}>Change password</Button>
              </div>
            </CardContent>
          </Card>
        </form>

        <Button variant="danger" onClick={() => void logout()}>
          Log out
        </Button>
      </div>
    </div>
  );
}
