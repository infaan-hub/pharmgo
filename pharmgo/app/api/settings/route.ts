// GET /api/settings — admin diagnostics (DB connectivity + counts).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;

    let dbOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }

    const [users, pharmacies, medicines, sales] = dbOk
      ? await Promise.all([
          prisma.user.count(),
          prisma.pharmacy.count(),
          prisma.medicine.count(),
          prisma.sale.count(),
        ])
      : [0, 0, 0, 0];

    return json({
      database: { connected: dbOk },
      counts: { users, pharmacies, medicines, sales },
      features: {
        rls_enabled: env.rlsEnabled,
        web_push: env.webPushEnabled,
        smtp: env.smtpConfigured,
        notification_test: env.notificationTestEnabled,
      },
      business_timezone: "Africa/Dar_es_Salaam",
    });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
