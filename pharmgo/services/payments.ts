import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import {
  canAccessSale,
  getSaleAccessShape,
  isPlatformRole,
} from "@/lib/pharmacy-access";
import type { CurrentUser } from "@/lib/auth/request";
import { parsePagination, pageEnvelope } from "@/lib/pagination";

const ALLOWED_STATUSES = new Set(["confirmed", "pending", "failed", "refunded"]);

export class PaymentError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}

function paymentDTO(p: {
  id: bigint;
  controlNumber: string;
  paymentMethod: string;
  status: string;
  saleId: bigint;
  confirmedById: bigint | null;
  proofImageName: string;
  proofImageContentType: string;
  proofImageData: Uint8Array | Buffer | null;
  createdAt: Date;
  updatedAt: Date;
  sale?: {
    id: bigint;
    finalAmount: Prisma.Decimal;
    status: string;
    customerFullName: string;
    userId: bigint | null;
    user?: { fullName: string; username: string; pharmacyId: bigint | null } | null;
    items?: Array<{ quantity: number }>;
  } | null;
  confirmedBy?: { fullName: string; username: string } | null;
}) {
  const hasProof = Boolean(
    p.proofImageName || p.proofImageContentType || p.proofImageData,
  );
  return {
    id: p.id.toString(),
    control_number: p.controlNumber,
    payment_method: p.paymentMethod,
    status: p.status,
    sale_id: p.saleId.toString(),
    sale_status: p.sale?.status ?? null,
    sale_total: p.sale ? String(p.sale.finalAmount) : null,
    customer_name: p.sale?.customerFullName ?? null,
    item_count: p.sale?.items?.reduce((s, i) => s + i.quantity, 0) ?? null,
    cashier_id: p.sale?.userId?.toString() ?? null,
    cashier_name: p.sale?.user
      ? p.sale.user.fullName || p.sale.user.username
      : null,
    pharmacy_id: p.sale?.user?.pharmacyId?.toString() ?? null,
    confirmed_by: p.confirmedById?.toString() ?? null,
    confirmed_by_name: p.confirmedBy
      ? p.confirmedBy.fullName || p.confirmedBy.username
      : null,
    proof_available: hasProof,
    proof_url: hasProof
      ? `/api/payments/${p.id.toString()}/proof?v=${p.updatedAt.getTime()}`
      : null,
    created_at: p.createdAt.toISOString(),
    updated_at: p.updatedAt.toISOString(),
  };
}

export async function listPayments(
  user: CurrentUser,
  query: { page?: string; page_size?: string; status?: string; pharmacy_id?: string },
  origin: string,
) {
  const pagination = parsePagination(query);
  const where: Prisma.PaymentWhereInput = {};
  if (query.status) where.status = query.status;
  if (!isPlatformRole(user.role)) {
    if (!user.pharmacyId) {
      return pageEnvelope([], 0, pagination, origin, "/api/payments");
    }
    where.sale = {
      OR: [
        { user: { pharmacyId: user.pharmacyId } },
        { items: { some: { medicine: { pharmacyId: user.pharmacyId } } } },
      ],
    };
  } else if (query.pharmacy_id && /^\d+$/.test(query.pharmacy_id)) {
    where.sale = { user: { pharmacyId: BigInt(query.pharmacy_id) } };
  }

  const [count, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: pagination.skip,
      take: pagination.pageSize,
      include: {
        confirmedBy: { select: { fullName: true, username: true } },
        sale: {
          include: {
            user: {
              select: { fullName: true, username: true, pharmacyId: true },
            },
            items: { select: { quantity: true } },
          },
        },
      },
    }),
  ]);
  return pageEnvelope(
    rows.map(paymentDTO),
    count,
    pagination,
    origin,
    "/api/payments",
  );
}

export async function updatePaymentStatus(
  user: CurrentUser,
  paymentId: bigint,
  statusRaw: string,
) {
  const nextStatus = statusRaw.trim();
  if (!ALLOWED_STATUSES.has(nextStatus)) {
    throw new PaymentError(
      "status must be confirmed, pending, failed, or refunded.",
    );
  }

  const existing = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { sale: true },
  });
  if (!existing) throw new PaymentError("Payment not found.", 404);

  const shape = await getSaleAccessShape(existing.saleId);
  if (!shape || !canAccessSale(user, shape)) {
    throw new PaymentError("Payment not found.", 404);
  }

  const previousStatus = existing.status;
  const updated = await prisma.payment.update({
    where: { id: paymentId },
    data: {
      status: nextStatus,
      confirmedById: nextStatus === "confirmed" ? user.id : existing.confirmedById,
    },
    include: {
      confirmedBy: { select: { fullName: true, username: true } },
      sale: {
        include: {
          user: {
            select: { fullName: true, username: true, pharmacyId: true },
          },
          items: { select: { quantity: true } },
        },
      },
    },
  });

  await recordAuditLog({
    actorId: user.id,
    action: "PAYMENT_STATUS_CHANGED",
    entityType: "PAYMENT",
    entityId: paymentId.toString(),
    summary: `Payment ${existing.controlNumber} ${previousStatus} → ${nextStatus} by ${user.fullName || user.username}.`,
  });

  // Receipt-ready notice to the cashier when someone else confirms.
  if (
    nextStatus === "confirmed" &&
    existing.sale.userId &&
    existing.sale.userId !== user.id
  ) {
    await createNotification({
      recipientId: existing.sale.userId,
      pharmacyId: user.pharmacyId,
      type: "PAYMENT_CONFIRMED",
      severity: "success",
      title: "Payment confirmed",
      body: `Payment ${existing.controlNumber} for sale #${existing.saleId.toString()} was confirmed by ${user.fullName || user.username}. Your receipt is ready.`,
      linkPath: `/receipt/${existing.saleId.toString()}`,
      entityType: "SALE",
      entityId: existing.saleId.toString(),
      dedupeKey: `PAYMENT_CONFIRMED:${paymentId.toString()}:${existing.sale.userId.toString()}`,
    }).catch(() => undefined);
  }

  return paymentDTO(updated);
}
