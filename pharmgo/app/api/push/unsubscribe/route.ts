// POST /api/push/unsubscribe — remove a device subscription.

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
    const body = (await request.json().catch(() => null)) as {
      endpoint?: string;
    } | null;
    if (body?.endpoint?.trim()) {
      await prisma.pushSubscription.deleteMany({
        where: { endpoint: body.endpoint.trim(), userId: auth.user.id },
      });
    } else {
      await prisma.pushSubscription.deleteMany({
        where: { userId: auth.user.id },
      });
    }
    return json({ detail: "Unsubscribed." });
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
