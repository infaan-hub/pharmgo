// GET/POST /api/payments/[id]/proof — mobile-money proof image.

import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { routeError } from "@/lib/route-error";
import { requirePos } from "@/lib/auth/request";
import { prisma } from "@/lib/db";
import { canAccessSale, getSaleAccessShape } from "@/lib/pharmacy-access";
import { imageResponse, parseUploadedImage } from "@/lib/media";
import { withRls } from "@/lib/rls";

function parseId(raw: string): bigint | null {
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

async function loadAccessiblePayment(
  userId: { role: string; pharmacyId: bigint | null; id: bigint },
  paymentId: bigint,
) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      saleId: true,
      proofImageData: true,
      proofImageContentType: true,
    },
  });
  if (!payment) return null;
  const shape = await getSaleAccessShape(payment.saleId);
  const user = userId as unknown as Parameters<typeof canAccessSale>[0];
  if (!shape || !canAccessSale(user, shape)) return null;
  return payment;
}

async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const paymentId = parseId(id);
    if (!paymentId) return json({ detail: "Payment not found." }, { status: 404 });
    const payment = await loadAccessiblePayment(guard.user, paymentId);
    if (!payment?.proofImageData)
      return json({ detail: "No payment proof." }, { status: 404 });
    return imageResponse(payment.proofImageData, payment.proofImageContentType);
  } catch (err) {
    return routeError(err);
  }
}

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const guard = await requirePos(request);
    if (!guard.ok) return guard.response;
    const { id } = await params;
    const paymentId = parseId(id);
    if (!paymentId) return json({ detail: "Payment not found." }, { status: 404 });
    const existing = await loadAccessiblePayment(guard.user, paymentId);
    if (!existing) return json({ detail: "Payment not found." }, { status: 404 });
    const image = await parseUploadedImage(request, "proof");
    const updated = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        proofImageData: image.data,
        proofImageName: image.name,
        proofImageContentType: image.contentType,
      },
      select: { id: true },
    });
    return json({ id: updated.id.toString(), proof_available: true });
  } catch (err) {
    return routeError(err);
  }
}

export const GET = withRls(handleGET);
export const POST = withRls(handlePOST);
