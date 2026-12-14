// POST /api/stock/adjustments — COUNT / DAMAGED / LOST / EXPIRED /
// ADJUSTMENT_IN / ADJUSTMENT_OUT (inventory roles only).

import { NextRequest } from "next/server";
import { z } from "zod";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requireInventory } from "@/lib/auth/request";
import { adjustStock, StockError } from "@/services/stock";
import { withRls } from "@/lib/rls";

const adjustmentSchema = z.object({
  medicineId: z.string().trim().regex(/^\d+$/, "Select a valid medicine."),
  reason: z.enum([
    "DAMAGED",
    "LOST",
    "EXPIRED",
    "COUNT",
    "ADJUSTMENT_IN",
    "ADJUSTMENT_OUT",
  ]),
  quantity: z.coerce.number().int().min(0).max(500_000),
  notes: z.string().trim().max(400).optional(),
});

async function handlePOST(request: NextRequest) {
  try {
    const guard = await requireInventory(request);
    if (!guard.ok) return guard.response;
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const parsed = adjustmentSchema.parse({
      medicineId:
        typeof body?.medicineId === "string"
          ? body.medicineId
          : typeof body?.medicine_id === "string"
            ? body.medicine_id
            : "",
      reason: body?.reason,
      quantity: body?.quantity,
      notes: typeof body?.notes === "string" ? body.notes : undefined,
    });
    const result = await adjustStock(guard.user, {
      medicineId: BigInt(parsed.medicineId),
      reason: parsed.reason,
      quantity: parsed.quantity,
      notes: parsed.notes,
    });
    return json(result, { status: 201 });
  } catch (err) {
    if (err instanceof StockError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const POST = withRls(handlePOST);
