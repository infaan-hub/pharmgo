// POST /api/notifications/read — mark one ({id}) or all ({all:true}) read.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { authenticate } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.ok) return json({ detail: auth.error }, { status: 401 });
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const now = new Date();
    if (body?.all === true) {
      await prisma.notification.updateMany({
        where: { recipientId: auth.user.id, isRead: false },
        data: { isRead: true, readAt: now },
      });
    } else if (typeof body?.id === "string" && body.id) {
      await prisma.notification.updateMany({
        where: { id: body.id, recipientId: auth.user.id },
        data: { isRead: true, readAt: now },
      });
    } else {
      return json({ detail: "Pass {id} or {all:true}." }, { status: 400 });
    }
    return json({ detail: "Marked as read." });
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
