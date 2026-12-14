// GET/POST /api/users — staff accounts (admin-managed).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { recordAuditLog } from "@/lib/audit";
import { adminCreateUser, AuthError } from "@/services/auth.service";
import { makePasswordSchema } from "@/lib/validation";
import { listUsers } from "@/services/users";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const origin = request.nextUrl.origin;
    return json(
      await listUsers(
        {
          page: sp.get("page") ?? undefined,
          page_size: sp.get("page_size") ?? undefined,
          search: sp.get("search") ?? undefined,
          role: sp.get("role") ?? undefined,
          pharmacy_id: sp.get("pharmacy_id") ?? undefined,
        },
        origin,
      ),
    );
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }

    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!username || !email || !password || !phone) {
      return json(
        { detail: "Username, email, phone, and password are required." },
        { status: 400 },
      );
    }
    const pw = makePasswordSchema({
      username,
      email,
      firstName: typeof body.first_name === "string" ? body.first_name : undefined,
      lastName: typeof body.last_name === "string" ? body.last_name : undefined,
    }).safeParse(password);
    if (!pw.success) {
      return json(
        { detail: pw.error.issues[0]?.message ?? "Invalid password." },
        { status: 400 },
      );
    }

    const user = await adminCreateUser({
      username,
      email,
      password,
      phone,
      first_name: typeof body.first_name === "string" ? body.first_name : undefined,
      last_name: typeof body.last_name === "string" ? body.last_name : undefined,
      full_name: typeof body.full_name === "string" ? body.full_name : undefined,
      role: typeof body.role === "string" ? body.role : undefined,
      pharmacy_id:
        typeof body.pharmacy_id === "string"
          ? body.pharmacy_id
          : typeof body.pharmacyId === "string"
            ? body.pharmacyId
            : undefined,
    });

    await recordAuditLog({
      actorId: guard.user.id,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: user.id,
      summary: `Account @${user.username} (${user.role}) created by ${guard.user.fullName || guard.user.username}.`,
    });

    return json(user, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return json({ detail: err.message }, { status: err.status });
    }
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
