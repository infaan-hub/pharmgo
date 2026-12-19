// POST /api/settings/changed — admin reports a settings change to other admins.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { createNotification } from "@/lib/notifications";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const summary =
      typeof body?.summary === "string" && body.summary.trim()
        ? body.summary.trim().slice(0, 500)
        : "System settings were changed.";

    const others = await prisma.user.findMany({
      where: { role: "admin", isActive: true, id: { not: guard.user.id } },
      select: { id: true },
    });
    const stamp = Date.now();
    await Promise.all(
      others.map((admin) =>
        createNotification({
          recipientId: admin.id,
          type: "SETTINGS_CHANGED",
          severity: "warning",
          title: "Settings changed",
          body: `${summary} (by ${guard.user.fullName || guard.user.username})`,
          linkPath: "/settings",
          entityType: "SETTINGS",
          dedupeKey: `SETTINGS_CHANGED:${stamp}:${admin.id.toString()}`,
        }).catch(() => 0),
      ),
    );
    return json({ detail: "Other administrators notified." });
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
