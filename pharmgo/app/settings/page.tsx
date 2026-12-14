"use client";

// System settings & diagnostics (admin).

import * as React from "react";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

  const testEnabled = testStatus?.enabled ?? info?.features.notification_test ?? false;

  return (
    <div className="mx-auto max-w-[1160px] space-y-6">
      <PageHeader
        title="Settings"
        description="Platform health, feature flags, and administrator alerts."
      />

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {loading && !info ? (
        <Skeleton className="h-64 w-full" />
      ) : info ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Notify administrators" subtitle="Bell-alert every other active admin about a settings change." />
            <CardContent>
              <form onSubmit={notifyAdmins} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="settings-summary" className="text-sm font-medium">
                      What changed?
                    </label>
                    <Input
                      id="settings-summary"
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      placeholder="e.g. Subscription renewal policy updated"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button type="submit" loading={notifying}>
                    Notify other admins
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="System diagnostics" subtitle="Database, features, and counts" />
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">PostgreSQL (Neon)</span>
                <Badge tone={info.database.connected ? "success" : "danger"}>
                  {info.database.connected ? "Connected" : "Unavailable"}
                </Badge>
              </div>
              {[
                ["Row-Level Security", info.features.rls_enabled],
                ["Web Push (VAPID)", testStatus?.web_push_enabled ?? info.features.web_push],
                ["Email (SMTP)", info.features.smtp],
                ["Test notifications", testEnabled],
              ].map(([label, on]) => (
                <div key={label as string} className="flex items-center justify-between">
                  <span className="text-muted">{label}</span>
                  <Badge tone={on ? "success" : "neutral"}>{on ? "Enabled" : "Disabled"}</Badge>
                </div>
              ))}
              <div className="flex items-center justify-between">
                <span className="text-muted">Business Timezone</span>
                <span className="font-mono text-xs">{info.business_timezone}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Currency</span>
                <span className="font-mono text-xs">TZS</span>
              </div>
              <div className="space-y-1.5 border-t border-white/[0.07] pt-3">
                {[
                  ["Staff accounts", info.counts.users],
                  ["Pharmacies", info.counts.pharmacies],
                  ["Medicines", info.counts.medicines],
                  ["Sales recorded", info.counts.sales],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex items-center justify-between">
                    <span className="text-muted">{label}</span>
                    <span className="font-semibold tabular-nums text-foreground">{value}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-white/[0.07] pt-3">
                <Button
                  variant="secondary"
                  loading={testing}
                  disabled={!testEnabled}
                  onClick={() => void sendTest()}
                >
                  Send test notification to all accounts
                </Button>
                {!testEnabled ? (
                  <p className="mt-2 text-xs text-muted">
                    Set <code className="font-mono text-foreground">NOTIFICATION_TEST_ENABLED=true</code> to enable the test sender.
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
