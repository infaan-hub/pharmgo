// GET/POST /api/categories

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireExplorer, requireProductManager } from "@/lib/auth/request";
import { recordAuditLog } from "@/lib/audit";
import { notifyAdmins, notifyPharmacyUsers } from "@/lib/notifications";
import {
  CatalogError,
  createCategory,
  listCategories,
} from "@/services/catalog";
import { withRls } from "@/lib/rls";

async function handleGET(request: NextRequest) {
  try {
    const guard = await requireExplorer(request);
    if (!guard.ok) return guard.response;
    const sp = request.nextUrl.searchParams;
    const pharmacyId =
      sp.get("pharmacy_id") && /^\d+$/.test(sp.get("pharmacy_id")!)
        ? BigInt(sp.get("pharmacy_id")!)
        : null;
    return json(await listCategories(guard.user, pharmacyId));
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireProductManager(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) return json({ detail: "Category name is required." }, { status: 400 });

    const category = await createCategory(guard.user, {
      name,
      description: typeof body?.description === "string" ? body.description : undefined,
      pharmacy_id: typeof body?.pharmacy_id === "string" ? body.pharmacy_id : undefined,
    });

    await recordAuditLog({
      actorId: guard.user.id,
      action: "CATEGORY_CREATED",
      entityType: "CATEGORY",
      entityId: category.id,
      summary: `Category "${name}" created by ${guard.user.fullName || guard.user.username}.`,
    });
    await notifyAdmins({
      type: "CATEGORY_CREATED",
      severity: "info",
      title: "Category created",
      body: `Category "${name}" was created by ${guard.user.fullName || guard.user.username}.`,
      linkPath: "/categories",
      entityType: "CATEGORY",
      entityId: category.id,
    }).catch(() => undefined);
    if (category.pharmacy_id) {
      await notifyPharmacyUsers(BigInt(category.pharmacy_id), ["manager"], {
        type: "CATEGORY_CREATED",
        severity: "info",
        title: "Category created",
        body: `Category "${name}" was created for your pharmacy.`,
        linkPath: "/categories",
        entityType: "CATEGORY",
        entityId: category.id,
        excludeUserId: guard.user.id,
      }).catch(() => undefined);
    }

    return json(category, { status: 201 });
  } catch (err) {
    if (err instanceof CatalogError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
