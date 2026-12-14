// PATCH/DELETE /api/users/[id] — staff account administration (admin).

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireAdmin } from "@/lib/auth/request";
import { deleteUser, updateUser } from "@/services/users";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const userId = parseId(id);
    if (!userId) return json({ detail: "User not found." }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body || typeof body !== "object") {
      return json({ detail: "A JSON body is required." }, { status: 400 });
    }
    const user = await updateUser(guard.user, userId, {
      role: typeof body.role === "string" ? body.role : undefined,
      pharmacy_id:
        body.pharmacy_id === null || typeof body.pharmacy_id === "string"
          ? (body.pharmacy_id as string | null)
          : typeof body.pharmacyId === "string"
            ? body.pharmacyId
            : undefined,
      is_active: typeof body.is_active === "boolean" ? body.is_active : undefined,
      locked: typeof body.locked === "boolean" ? body.locked : undefined,
      full_name: typeof body.full_name === "string" ? body.full_name : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      email: typeof body.email === "string" ? body.email : undefined,
    });
    return json(user);
  } catch (err) {
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireAdmin(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const userId = parseId(id);
    if (!userId) return json({ detail: "User not found." }, { status: 404 });
    await deleteUser(guard.user, userId);
    return json({ detail: "User deleted." });
  } catch (err) {
    return routeError(err);
  }
}

export const PATCH = withRls(handlePATCH);
export const DELETE = withRls(handleDELETE);
