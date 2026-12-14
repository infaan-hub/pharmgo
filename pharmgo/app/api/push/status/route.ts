// GET /api/push/status — Web Push availability for this device/user.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { authenticate } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const auth = await authenticate(request);
    if (!auth.ok) return json({ detail: auth.error }, { status: 401 });
    const subscribed = env.webPushEnabled
      ? (await prisma.pushSubscription.count({
          where: { userId: auth.user.id },
        })) > 0
      : false;
    return json({
      enabled: env.webPushEnabled,
      public_key: env.webPushEnabled ? env.vapidPublicKey : null,
      subscribed,
    });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
