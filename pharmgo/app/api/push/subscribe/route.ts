// POST /api/push/subscribe — register a device Web Push subscription.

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
      keys?: { p256dh?: string; auth?: string };
      userAgent?: string;
    } | null;
    const endpoint = body?.endpoint?.trim();
    const p256dh = body?.keys?.p256dh?.trim();
    const authKey = body?.keys?.auth?.trim();
    if (!endpoint || !p256dh || !authKey) {
      return json(
        { detail: "endpoint and keys{p256dh,auth} are required." },
        { status: 400 },
      );
    }
    await prisma.pushSubscription.upsert({
      where: { endpoint: endpoint.slice(0, 1024) },
      create: {
        userId: auth.user.id,
        endpoint: endpoint.slice(0, 1024),
        p256dh: p256dh.slice(0, 255),
        auth: authKey.slice(0, 255),
        userAgent: body?.userAgent?.slice(0, 512) ?? null,
      },
      update: {
        userId: auth.user.id,
        p256dh: p256dh.slice(0, 255),
        auth: authKey.slice(0, 255),
        userAgent: body?.userAgent?.slice(0, 512) ?? null,
      },
    });
    return json({ detail: "Subscribed." }, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
