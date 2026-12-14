import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Web Push delivery (VAPID). Disabled unless both keys are configured;
 * every failure is swallowed so push can never break a business flow.
 * The `web-push` package is loaded lazily to keep cold starts light.
 */

let configured = false;

async function getWebPush() {
  const webPush = (await import("web-push")).default;
  if (!configured) {
    webPush.setVapidDetails(
      env.vapidSubject,
      env.vapidPublicKey,
      env.vapidPrivateKey,
    );
    configured = true;
  }
  return webPush;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
}

/** Send a push to every subscribed device of a user. Returns devices hit. */
export async function sendPushToUser(
  userId: bigint,
  payload: PushPayload,
): Promise<number> {
  if (!env.webPushEnabled) return 0;
  let subscriptions;
  try {
    subscriptions = await prisma.pushSubscription.findMany({
      where: { userId },
    });
  } catch {
    return 0;
  }
  if (subscriptions.length === 0) return 0;

  let delivered = 0;
  try {
    const webPush = await getWebPush();
    const message = JSON.stringify(payload);
    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            message,
            { timeout: 10_000 },
          );
          delivered += 1;
        } catch (err) {
          const statusCode =
            err && typeof err === "object" && "statusCode" in err
              ? (err as { statusCode?: number }).statusCode
              : undefined;
          // 404/410: subscription is gone for good — prune it.
          if (statusCode === 404 || statusCode === 410) {
            await prisma.pushSubscription
              .delete({ where: { id: sub.id } })
              .catch(() => undefined);
          }
        }
      }),
    );
  } catch {
    return delivered;
  }
  return delivered;
}
