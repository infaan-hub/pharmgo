// GET /api/notifications — my bell + unread count (72h TTL purge).
// DELETE /api/notifications/?all=1 — clear all mine.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { authenticate } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { deleteExpiredNotifications } from "@/lib/notifications";
import { withRls } from "@/lib/rls";

function dto(n: {
  id: string;
  type: string;
  severity: string;
  title: string;
  body: string;
  linkPath: string | null;
  entityType: string | null;
  entityId: string | null;
  pharmacyId: bigint | null;
  isRead: boolean;
  createdAt: Date;
}) {
  return {
    id: n.id,
    type: n.type,
    severity: n.severity,
    title: n.title,
    body: n.body,
    link_path: n.linkPath,
    entity_type: n.entityType,
    entity_id: n.entityId,
    pharmacy_id: n.pharmacyId?.toString() ?? null,
    is_read: n.isRead,
    created_at: n.createdAt.toISOString(),
  };
}

async function handleGET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.ok) return json({ detail: auth.error }, { status: 401 });
    // TTL purge is throttled internally; overlap it with the inbox reads.
    const [[rows, unreadCount]] = await Promise.all([
      Promise.all([
        prisma.notification.findMany({
          where: { recipientId: auth.user.id },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        prisma.notification.count({
          where: { recipientId: auth.user.id, isRead: false },
        }),
      ]),
      deleteExpiredNotifications().catch(() => undefined),
    ]);
    return json({ results: rows.map(dto), unread_count: unreadCount });
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.ok) return json({ detail: auth.error }, { status: 401 });
    const all = request.nextUrl.searchParams.get("all") === "1";
    const id = request.nextUrl.searchParams.get("id");
    if (all) {
      await prisma.notification.deleteMany({
        where: { recipientId: auth.user.id },
      });
    } else if (id) {
      await prisma.notification.deleteMany({
        where: { id, recipientId: auth.user.id },
      });
    } else {
      return json({ detail: "Pass ?all=1 or ?id=<id>." }, { status: 400 });
    }
    return json({ detail: "Notifications cleared." });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const DELETE = withRls(handleDELETE);
