// POST /api/auth/change-password — authenticated password change.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAuth } from "@/lib/auth/request";
import { changePassword } from "@/services/auth.service";
import { changePasswordSchema } from "@/lib/validation";
import { withRls } from "@/lib/rls";

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAuth(request);
    if (!guard.ok) return guard.response;
    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.parse(body);
    await changePassword(
      guard.user.id,
      parsed.current_password,
      parsed.new_password,
    );
    return json({ detail: "Password changed successfully." });
  } catch (err) {
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
