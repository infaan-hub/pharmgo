// GET /api/stock/movements/staff — staff who performed movements (filter).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireStaff } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    const rows = await prisma.user.findMany({
      where: {
        ...(guard.user.pharmacyId
          ? { pharmacyId: guard.user.pharmacyId }
          : {}),
        stockMovements: { some: {} },
      },
      select: { id: true, fullName: true, username: true },
      orderBy: { fullName: "asc" },
    });
    return json({
      results: rows.map((u) => ({
        id: u.id.toString(),
        name: u.fullName || u.username,
        username: u.username,
      })),
    });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
