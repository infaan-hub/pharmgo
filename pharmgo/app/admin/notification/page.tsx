"use client";

// Admin notification test sender (`/admin/notification`).

import * as React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { apiGet, apiPost, errorMessage } from "@/lib/api";

export default function AdminNotificationPage() {
  const toast = useToast();
  const [enabled, setEnabled] = React.useState<boolean | null>(null);
  const [sending, setSending] = React.useState(false);
  const [sentTo, setSentTo] = React.useState<number | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    apiGet<{ enabled: boolean }>("/api/notifications/test/", {
      bypassCache: true,
    })
      .then((res) => {
        if (!cancelled) setEnabled(res.enabled);
      })
      .catch(() => {
        if (!cancelled) setEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSend() {
    if (sending) return;
    setSending(true);
    setSentTo(null);
    try {
      const res = await apiPost<{ detail: string; recipients?: number }>(
        "/api/notifications/test/",
        {},
      );
      setSentTo(res.recipients ?? null);
      toast(res.detail);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      <PageHeader
        title="Notifications"
        description="Send a test device notification to every active account so you can verify the bell and device alerts on all devices."
      />

      <Card>
        <CardHeader title="Test device notification" />
        <CardContent className="space-y-4">
          {enabled === null ? (
            <p className="text-sm text-muted">Checking test status…</p>
          ) : enabled ? (
            <>
              <p className="text-sm text-muted">
                Test notifications are{" "}
                <strong className="text-foreground">enabled</strong> by the{" "}
                <code className="font-mono text-foreground">
                  NOTIFICATION_TEST_ENABLED
                </code>{" "}
                environment variable. Sending creates a bell notification for
                every active account — signed-in devices will see it in the
                header bell within about 30 seconds. When Web Push is
                configured (VAPID keys set), subscribed devices also receive
                an instant browser push notification.
              </p>
              <Button
                size="lg"
                onClick={() => void handleSend()}
                loading={sending}
              >
                Send test notification to all devices
              </Button>
              {sentTo !== null ? (
                <p className="text-sm text-success">
                  Sent to {sentTo} active account(s).
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                Test notifications are{" "}
                <strong className="text-foreground">disabled</strong>. Set{" "}
                <code className="font-mono text-foreground">
                  NOTIFICATION_TEST_ENABLED=true
                </code>{" "}
                in the server environment and restart the app to enable the
                test sender.
              </p>
              <Button size="lg" disabled>
                Send test notification to all devices
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
