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
  sweepDailyExpiryDigest,
  sweepDailyLowStockDigest,
  sweepDailySalesDigest,
  sweepDeadStockDigest,
  sweepEndedSubscriptionAdminAlerts,
  sweepWeeklyAdminDigest,
} from "@/lib/notifications";

export const dynamic = "force-dynamic";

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
  for (const member of staff) {
    await sweepDailySalesDigest(member).catch(() => undefined);
    await sweepDailyLowStockDigest(member).catch(() => undefined);
    await sweepDailyExpiryDigest(member).catch(() => undefined);
    await sweepDeadStockDigest(member).catch(() => undefined);
    processed += 1;
  }

  const admins = await prisma.user.findMany({
    where: { role: "admin", isActive: true },
    select: { id: true, role: true },
  });

  for (const admin of admins) {
    await sweepEndedSubscriptionAdminAlerts(admin).catch(() => undefined);
    await sweepWeeklyAdminDigest(admin).catch(() => undefined);
  }

  return NextResponse.json({
    ok: true,
    staff: processed,
    admins: admins.length,
  });
}
