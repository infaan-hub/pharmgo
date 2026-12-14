import { prisma } from "@/lib/db";

/**
 * Immutable actor/entity audit trail for sensitive mutations (stock
 * adjustments, sale cancellations, account/pharmacy administration).
 * Best-effort: failures are logged and swallowed so auditing can never
 * break the underlying business transaction.
 */
export async function recordAuditLog(input: {
  actorId?: bigint | null;
  action: string;
  entityType: string;
  entityId: string;
  summary?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        summary: input.summary ?? "",
        metadata: (input.metadata ?? undefined) as never,
      },
    });
  } catch (error) {
    console.error("[audit] write failed:", error);
  }
}
