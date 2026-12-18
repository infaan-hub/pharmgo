"use client";

// Current user profile, subscription, password & device notifications.

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useNotifications } from "@/components/notifications/notifications-provider";
import {
  apiPatch,
  apiPost,
  apiUpload,
  changePasswordRequest,
  errorMessage,
  fetchMe,
} from "@/lib/api";
import { subscriptionStatus } from "@/lib/subscription";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatBusinessDate } from "@/lib/format";
import { roleLabel } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import {
  appendImageFile,
  IMAGE_ACCEPT,
} from "@/lib/image-upload";
import type { Pharmacy } from "@/types/api";

export default function ProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const { subscribePush, pushEnabled } = useNotifications();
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
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [pharmacy, setPharmacy] = React.useState<Pharmacy | null>(null);
  const [pushBusy, setPushBusy] = React.useState(false);
  const [appMode, setAppMode] = React.useState<string | null>(null);
  const photoRef = React.useRef<HTMLInputElement>(null);

  // Shows whether the device launched us as an installed app (standalone)
  // or as a browser page - handy when testing "Add to Home Screen".
  React.useEffect(() => {
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    setAppMode(`${standalone ? "installed" : "browser"}${ios ? " · iOS" : ""}`);
  }, []);

  React.useEffect(() => {
    if (user) {
      setForm({
        full_name: user.full_name ?? "",
        phone: user.phone ?? "",
        address: user.address ?? "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/pharmacies/me/", { credentials: "include" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as Pharmacy;
      })
      .then((d) => {
        if (!cancelled) setPharmacy(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setProfileError(null);
    try {
      await apiPatch("/api/auth/me/", {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      });
      await refreshUser();
      toast("Profile updated.");
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (passwords.next !== passwords.confirm) {
      setPasswordError("New passwords do not match.");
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
      setPasswordError(errorMessage(err));
    } finally {
      setChanging(false);
    }
  };

  const uploadPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const input = event.currentTarget;
    try {
      const fd = new FormData();
      await appendImageFile(fd, file);
      await apiUpload("/api/auth/me/image/", fd);
      await fetchMe().catch(() => undefined);
      await refreshUser();
      toast("Profile photo updated.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      input.value = "";
    }
  };

  const unsubscribePush = async () => {
    setPushBusy(true);
    try {
      await apiPost("/api/push/unsubscribe/", {});
      toast("Device notifications turned off on this device.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setPushBusy(false);
    }
  };

  if (!user) return null;

  const subStatus = pharmacy
    ? subscriptionStatus({
        startAt: pharmacy.subscription.start_at
          ? new Date(pharmacy.subscription.start_at)
          : null,
        endAt: pharmacy.subscription.end_at
          ? new Date(pharmacy.subscription.end_at)
          : null,
        bonusDays: pharmacy.subscription.bonus_days,
      })
    : null;

  const headerCls = "p-2.5 pb-1 sm:p-4 sm:pb-1.5 lg:p-5";
  const contentCls = "p-2.5 pt-0 sm:p-4 lg:p-5";
  const labelCls = "text-[10px] font-medium sm:text-xs lg:text-sm";
  const inputCls = "h-8 px-3 text-xs sm:h-10 sm:px-4 sm:text-sm lg:h-9";
  const buttonCls = "h-8 px-3 text-xs sm:h-9 sm:px-4 sm:text-sm";
  const errorCls =
    "rounded-md border border-danger/20 bg-danger/10 p-2 text-[10px] text-danger sm:p-2.5 sm:text-xs lg:p-3 lg:text-sm";

  return (
    <div className="mobile-zoom-panel mx-auto max-w-[1040px] space-y-2.5 sm:space-y-4 lg:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
            My Profile
          </h1>
          {appMode ? (
            <p className="text-[10px] text-faint sm:text-xs">App mode: {appMode}</p>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="h-7 px-2.5 text-[11px] sm:h-8"
          onClick={() => void logout()}
        >
          Log out
        </Button>
      </div>

      <Card>
        <CardHeader title="Profile Image" className={headerCls} />
        <CardContent className={contentCls}>
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between lg:gap-5">
            <div className="flex items-center gap-2 sm:gap-3 lg:gap-4">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#D2E2EC] bg-[#1c1c1e] text-sm font-bold text-white shadow-lg sm:h-14 sm:w-14">
                {user.profile_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.profile_image_url}
                    alt={user.full_name || user.username}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (user.full_name || user.username).slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="font-display text-xs font-bold text-white sm:text-sm lg:text-base">
                  {user.full_name || user.username}
                </p>
                <p className="text-[10px] text-[#D2E2EC] sm:text-xs">
                  {roleLabel(user.role)}
                </p>
                <p className="mt-0.5 text-[10px] leading-snug text-muted sm:mt-1 sm:text-xs">
                  @{user.username} · {user.email}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={photoRef}
                type="file"
                accept={IMAGE_ACCEPT}
                className="sr-only"
                onChange={(e) => void uploadPhoto(e)}
              />
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2.5 text-[11px] sm:h-8"
                onClick={() => photoRef.current?.click()}
              >
                Change photo
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {pharmacy ? (
        <Card>
          <CardHeader title="Pharmacy Subscription" className={headerCls} />
          <CardContent
            className={`space-y-1.5 sm:space-y-2 lg:text-sm ${contentCls} text-[10px] leading-snug sm:text-xs`}
          >
            <p className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-muted">{pharmacy.name}</span>
              {subStatus ? (
                <Badge
                  tone={
                    subStatus === "active"
                      ? "success"
                      : subStatus === "ended"
                        ? "danger"
                        : subStatus === "scheduled"
                          ? "primary"
                          : "neutral"
                  }
                >
                  {subStatus === "active"
                    ? "Active"
                    : subStatus === "scheduled"
                      ? "Not started"
                      : subStatus === "ended"
                        ? "Ended"
                        : "Not set"}
                </Badge>
              ) : null}
            </p>
            <p className="text-muted">
              {pharmacy.subscription.start_at || pharmacy.subscription.end_at
                ? `${formatBusinessDate(pharmacy.subscription.start_at)} → ${formatBusinessDate(pharmacy.subscription.end_at)}${
                    pharmacy.subscription.bonus_days > 0
                      ? ` (includes ${pharmacy.subscription.bonus_days} bonus day(s))`
                      : ""
                  }`
                : "No subscription window is set for this pharmacy yet — ask an administrator."}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <form onSubmit={saveProfile}>
        <Card>
          <CardHeader title="Personal Details" className={headerCls} />
          <CardContent className={`space-y-3 ${contentCls}`}>
            {profileError ? (
              <div className={errorCls} role="alert">
                {profileError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="profile-name" className={labelCls}>Full Name</label>
                <Input id="profile-name" value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} className={inputCls} />
              </div>
              <div className="space-y-1">
                <label htmlFor="profile-phone" className={labelCls}>Phone</label>
                <Input id="profile-phone" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className={inputCls} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="profile-address" className={labelCls}>Address</label>
                <Input id="profile-address" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} className={inputCls} />
              </div>
            </div>
            <Button type="submit" size="sm" loading={saving} className={buttonCls}>
              Save profile
            </Button>
          </CardContent>
        </Card>
      </form>

      <form onSubmit={changePassword}>
        <Card>
          <CardHeader title="Change Password" className={headerCls} />
          <CardContent className={`space-y-3 ${contentCls}`}>
            {passwordError ? (
              <div className={errorCls} role="alert">
                {passwordError}
              </div>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="pw-current" className={labelCls}>Current Password</label>
                <Input id="pw-current" type="password" value={passwords.current} onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))} required autoComplete="current-password" className={inputCls} />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw-new" className={labelCls}>New Password</label>
                <Input id="pw-new" type="password" value={passwords.next} onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))} required autoComplete="new-password" className={inputCls} />
              </div>
              <div className="space-y-1">
                <label htmlFor="pw-confirm" className={labelCls}>Confirm New Password</label>
                <Input id="pw-confirm" type="password" value={passwords.confirm} onChange={(e) => setPasswords((p) => ({ ...p, confirm: e.target.value }))} required autoComplete="new-password" className={inputCls} />
              </div>
            </div>
            <Button type="submit" size="sm" loading={changing} className={buttonCls}>
              Change password
            </Button>
          </CardContent>
        </Card>
      </form>

      <Card>
        <CardHeader title="Device Notifications" className={headerCls} />
        <CardContent className={`space-y-1.5 sm:space-y-2 lg:space-y-3 ${contentCls} text-[10px] leading-snug sm:text-xs lg:text-sm`}>
          <p className="text-muted">
            Get instant browser alerts on this device for low stock,
            prescription decisions, and subscription notices.
          </p>
          <p className="text-muted">
            Web Push is {pushEnabled ? "configured on this server" : "not configured yet — ask an administrator to set VAPID keys"}.
            Bell notifications always work in-app.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              loading={pushBusy}
              className={buttonCls}
              onClick={async () => {
                setPushBusy(true);
                const ok = await subscribePush().catch(() => false);
                setPushBusy(false);
                toast(
                  ok ? "Device notifications enabled." : "Could not enable device notifications on this browser.",
                  ok ? "success" : "error",
                );
              }}
            >
              Enable on this device
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className={buttonCls}
              loading={pushBusy}
              onClick={() => void unsubscribePush()}
            >
              Turn off on this device
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
