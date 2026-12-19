// GET/POST /api/notifications/test — admin test sender (env-gated).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { createNotification } from "@/lib/notifications";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    return json({
      enabled: env.notificationTestEnabled,
      web_push_enabled: env.webPushEnabled,
    });
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    if (!env.notificationTestEnabled) {
      return json(
        { detail: "Test notifications are disabled (NOTIFICATION_TEST_ENABLED)." },
        { status: 403 },
      );
    }
    const users = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, pharmacyId: true },
    });
    const sent = await Promise.all(
      users.map((u) =>
        createNotification({
          recipientId: u.id,
          pharmacyId: u.pharmacyId,
          type: "TEST",
          severity: "info",
          title: "Test notification",
          body: `This is a test alert from ${guard.user.fullName || guard.user.username} at ${new Date().toISOString()}.`,
          linkPath: "/dashboard",
          dedupeKey: `TEST:${Date.now()}:${u.id.toString()}`,
        }).catch(() => -1),
      ),
    );
    const delivered = sent.filter((count) => count >= 0).length;
    return json({
      detail: `Test notification sent to ${delivered} account(s).`,
      recipients: delivered,
    });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
