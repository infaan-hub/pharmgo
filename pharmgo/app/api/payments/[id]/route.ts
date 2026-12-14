// PATCH /api/payments/[id] — confirm/update reconciliation status.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import {
  PaymentError,
  updatePaymentStatus,
} from "@/services/payments";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const paymentId = parseId(id);
    if (!paymentId)
      return json({ detail: "Payment not found." }, { status: 404 });
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const status = typeof body?.status === "string" ? body.status : "";
    return json(await updatePaymentStatus(guard.user, paymentId, status));
  } catch (err) {
    if (err instanceof PaymentError)
      return json({ detail: err.message }, { status: err.status });
    return routeError(err);
  }
}

export const PATCH = withRls(handlePATCH);
