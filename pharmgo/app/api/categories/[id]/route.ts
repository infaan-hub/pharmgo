// PATCH/DELETE /api/categories/[id]

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireProductManager } from "@/lib/auth/request";
import { recordAuditLog } from "@/lib/audit";
import {
  CatalogError,
  deleteCategory,
  updateCategory,
} from "@/services/catalog";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const categoryId = parseId(id);
    if (!categoryId) return json({ detail: "Category not found." }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const category = await updateCategory(guard.user, categoryId, {
      name: typeof body?.name === "string" ? body.name : undefined,
      description:
        typeof body?.description === "string" ? body.description : undefined,
    });
    await recordAuditLog({
      actorId: guard.user.id,
      action: "CATEGORY_UPDATED",
      entityType: "CATEGORY",
      entityId: category.id,
      summary: `Category "${category.name}" updated by ${guard.user.fullName || guard.user.username}.`,
    });
    return json(category);
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

async function handleDELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const categoryId = parseId(id);
    if (!categoryId) return json({ detail: "Category not found." }, { status: 404 });
    await deleteCategory(guard.user, categoryId);
    await recordAuditLog({
      actorId: guard.user.id,
      action: "CATEGORY_DELETED",
      entityType: "CATEGORY",
      entityId: categoryId.toString(),
      summary: `Category deleted by ${guard.user.fullName || guard.user.username}.`,
    });
    return json({ detail: "Category deleted." });
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const PATCH = withRls(handlePATCH);
export const DELETE = withRls(handleDELETE);
