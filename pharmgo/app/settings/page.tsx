"use client";

// System settings & diagnostics (admin).

import * as React from "react";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

interface SystemInfo {
  database: { connected: boolean };
  counts: { users: number; pharmacies: number; medicines: number; sales: number };
  features: {
    rls_enabled: boolean;
    web_push: boolean;
    smtp: boolean;
    notification_test: boolean;
  };
  business_timezone: string;
}

export default function SettingsPage() {
  const toast = useToast();
  const [info, setInfo] = React.useState<SystemInfo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState("");
  const [notifying, setNotifying] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [testStatus, setTestStatus] = React.useState<{ enabled: boolean; web_push_enabled: boolean } | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [sys, test] = await Promise.all([
        apiGet<SystemInfo>("/api/settings/", { bypassCache: true }),
        apiGet<{ enabled: boolean; web_push_enabled: boolean }>(
          "/api/notifications/test/",
          { bypassCache: true },
        ).catch(() => null),
      ]);
      setInfo(sys);
      setTestStatus(test);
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

  const notifyAdmins = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotifying(true);
    try {
      await apiPost("/api/settings/changed/", {
        summary: summary.trim() || "System settings were changed.",
      });
      toast("Other administrators notified.");
      setSummary("");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setNotifying(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const data = await apiPost<{ detail: string }>("/api/notifications/test/", {});
      toast(data.detail);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Settings & diagnostics"
        description="Platform health, feature flags, and administrator alerts."
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      {loading && !info ? (
        <Skeleton className="h-64 w-full" />
      ) : info ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title="Database" subtitle="Neon PostgreSQL via Prisma" />
            <CardContent className="space-y-3 py-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">Connection</span>
                <Badge tone={info.database.connected ? "success" : "danger"}>
                  {info.database.connected ? "Connected" : "Unavailable"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Business timezone</span>
                <span className="font-medium text-foreground">{info.business_timezone}</span>
              </div>
              {[
                ["Staff accounts", info.counts.users],
                ["Pharmacies", info.counts.pharmacies],
                ["Medicines", info.counts.medicines],
                ["Sales recorded", info.counts.sales],
              ].map(([label, value]) => (
                <div key={label as string} className="flex items-center justify-between">
                  <span className="text-muted">{label}</span>
                  <span className="font-semibold text-foreground">{value}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Feature flags" subtitle="Configured by environment" />
            <CardContent className="space-y-3 py-4 text-sm">
              {[
                ["Postgres Row-Level Security", info.features.rls_enabled],
                ["Web Push (VAPID)", info.features.web_push],
                ["SMTP email receipts", info.features.smtp],
                ["Test notifications", testStatus?.enabled ?? info.features.notification_test],
              ].map(([label, on]) => (
                <div key={label as string} className="flex items-center justify-between">
                  <span className="text-muted">{label}</span>
                  <Badge tone={on ? "success" : "neutral"}>{on ? "Enabled" : "Disabled"}</Badge>
                </div>
              ))}
              <div className="border-t border-white/[0.07] pt-3">
                <Button
                  variant="secondary"
                  loading={testing}
                  disabled={!testStatus?.enabled}
                  onClick={() => void sendTest()}
                >
                  Send test notification to all accounts
                </Button>
                {!testStatus?.enabled ? (
                  <p className="mt-2 text-xs text-faint">
                    Set NOTIFICATION_TEST_ENABLED=true to enable the test sender.
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card className="xl:col-span-2">
            <CardHeader
              title="Notify administrators"
              subtitle="Bell-alert every other active admin about a settings change."
            />
            <CardContent className="py-4">
              <form onSubmit={notifyAdmins} className="flex flex-wrap items-end gap-3">
                <Field label="What changed?" className="min-w-[260px] flex-1">
                  <Input
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="e.g. Subscription renewal policy updated"
                  />
                </Field>
                <Button type="submit" loading={notifying}>
                  Notify other admins
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
