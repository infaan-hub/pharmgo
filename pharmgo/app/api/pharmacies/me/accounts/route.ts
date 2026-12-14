// GET /api/pharmacies/me/accounts — own-pharmacy staff roster (read-only).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireStaff } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { userDTO } from "@/services/users";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireStaff(request);
    if (!guard.ok) return guard.response;
    if (!guard.user.pharmacyId) return json({ results: [], count: 0 });
    const rows = await prisma.user.findMany({
      where: { pharmacyId: guard.user.pharmacyId },
      orderBy: [{ role: "asc" }, { fullName: "asc" }],
      include: { pharmacy: { select: { id: true, name: true } } },
    });
    return json({ results: rows.map(userDTO), count: rows.length });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
