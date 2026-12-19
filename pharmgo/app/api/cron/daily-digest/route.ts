// GET /api/cron/daily-digest — scheduler (daily 00:05 Africa/Dar_es_Salaam,
// i.e. 21:05 UTC) sending yesterday's sales digest + daily low-stock,
// expiry, and dead-stock summaries to every active pharmacy
// manager/dispenser, plus ended-subscription alerts and (Mondays) the
// weekly digest to admins.
// Protected by CRON_SECRET. Lazy sign-in sweeps remain as fallback.

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import {
  deleteExpiredNotifications,
  sweepDailyExpiryDigest,
  sweepDailyLowStockDigest,
  sweepDailySalesDigest,
  sweepDeadStockDigest,
  sweepEndedSubscriptionAdminAlerts,
  sweepWeeklyAdminDigest,
} from "@/lib/notifications";

export const dynamic = "force-dynamic";

/** Run async workers over items with bounded concurrency. */
async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const item = items[nextIndex++]!;
        await worker(item);
      }
    },
  );
  await Promise.all(runners);
}

export async function GET(request: Request) {
  const secret = env.cronSecret;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }

  const staff = await prisma.user.findMany({
    where: {
      role: { in: ["manager", "dispenser"] },
      isActive: true,
      pharmacyId: { not: null },
    },
    select: { id: true, role: true, pharmacyId: true },
  });

  let processed = 0;
  // Per-member sweeps are independent (all deduped), and members are
  // processed in bounded parallel batches so a large pharmacy roster does
  // not serialize every aggregate query.
  const cleanup = deleteExpiredNotifications().catch(() => undefined);
  await runPool(staff, 8, async (member) => {
    await Promise.all([
      sweepDailySalesDigest(member).catch(() => undefined),
      sweepDailyLowStockDigest(member).catch(() => undefined),
      sweepDailyExpiryDigest(member).catch(() => undefined),
      sweepDeadStockDigest(member).catch(() => undefined),
    ]);
    processed += 1;
  });

  const admins = await prisma.user.findMany({
    where: { role: "admin", isActive: true },
    select: { id: true, role: true },
  });

  await runPool(admins, 8, async (admin) => {
    await Promise.all([
      sweepEndedSubscriptionAdminAlerts(admin).catch(() => undefined),
      sweepWeeklyAdminDigest(admin).catch(() => undefined),
    ]);
  });
  await cleanup;

  return NextResponse.json({
    ok: true,
    staff: processed,
    admins: admins.length,
  });
}
