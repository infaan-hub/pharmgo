// Persisted per-user notifications for the header bell.
//
// Business events create rows here (stock levels, prescription decisions,
// prescription decisions, account/pharmacy administration, security); the
// /api/notifications routes serve them to the signed-in recipient.
// Creation is best-effort: failures are logged and swallowed so a
// notification can never break the underlying business transaction.

import { Prisma } from "@prisma/client";
import { prisma, runUnrestricted } from "@/lib/db";
import { sendPushToUser } from "@/lib/push";
import { LOW_STOCK_THRESHOLD, EXPIRY_WARNING_DAYS, DEAD_STOCK_DAYS } from "@/lib/inventory";
import { formatBusinessDate, formatBusinessDateTime, formatMoney } from "@/lib/format";
import {
  effectiveSubscriptionEnd,
  subscriptionNotice,
  subscriptionNoticeDedupeKey,
} from "@/lib/subscription";
import { normalizeRole } from "@/lib/auth/roles";
import {
  BUSINESS_TIME_ZONE,
  addZonedDays,
  getZonedParts,
  startOfZonedDay,
  startOfZonedWeek,
} from "@/lib/timezone";
import { LARGE_DISCOUNT_THRESHOLD_PCT, NOTIFICATION_TTL_MS } from "@/lib/constants";

export type NotificationSeverity = "critical" | "warning" | "info" | "success";

export interface NotificationInput {
  recipientId: bigint;
  pharmacyId?: bigint | null;
  type: string;
  severity?: NotificationSeverity;
  title: string;
  body?: string;
  linkPath?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  dedupeKey?: string | null;
  /** When true, an existing row with the dedupe key suppresses creation
   *  even after it has been read. */
  dedupeOnce?: boolean;
}

function isMissingNotificationTable(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

/** Create one notification row. Duplicate unread dedupe keys are skipped.
 *  Returns the number of devices the Web Push was delivered to. */
export async function createNotification(
  input: NotificationInput,
): Promise<number> {
  try {
    if (input.dedupeKey) {
      const existing = await prisma.notification.findFirst({
        where: {
          recipientId: input.recipientId,
          dedupeKey: input.dedupeKey,
          ...(input.dedupeOnce ? {} : { isRead: false }),
        },
        select: { id: true },
      });
      if (existing) return 0;
    }
    await prisma.notification.create({
      data: {
        recipientId: input.recipientId,
        pharmacyId: input.pharmacyId ?? null,
        type: input.type,
        severity: input.severity ?? "info",
        title: input.title.slice(0, 160),
        body: (input.body ?? "").slice(0, 500),
        linkPath: input.linkPath ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        dedupeKey: input.dedupeKey ?? null,
      },
    });

    // Mirror to the recipient's devices via Web Push (no-op unless VAPID
    // is configured).
    return await sendPushToUser(input.recipientId, {
      title: input.title,
      body: input.body ?? "",
      url: input.linkPath ?? "/",
    }).catch(() => 0);
  } catch (error) {
    if (isMissingNotificationTable(error)) return 0;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return 0; // concurrent duplicate suppressed by the unique dedupe key
    }
    console.error("Notification write failed:", error);
    return 0;
  }
}

type NotificationPayload = Omit<NotificationInput, "recipientId"> & {
  dedupeKeyBase?: string | null;
};

/** Create the same notification for several recipients (deduped per user). */
export async function notifyUsers(
  recipientIds: bigint[],
  payload: NotificationPayload,
): Promise<number> {
  if (recipientIds.length === 0) return 0;
  // Recipients are independent and each create is best-effort; fan out
  // concurrently so one push/DB round-trip doesn't serialize the next.
  const delivered = await Promise.all(
    recipientIds.map((recipientId) =>
      createNotification({
        ...payload,
        recipientId,
        dedupeKey: payload.dedupeKeyBase
          ? `${payload.dedupeKeyBase}:${recipientId.toString()}`
          : (payload.dedupeKey ?? null),
      }).catch(() => 0),
    ),
  );
  return delivered.reduce((sum, count) => sum + count, 0);
}

/** Notify every active administrator (platform-wide fan-out). */
export async function notifyAdmins(
  payload: NotificationPayload & { pharmacyId?: bigint | null },
): Promise<number> {
  const admins = await runUnrestricted(() =>
    prisma.user.findMany({
      where: { role: "admin", isActive: true },
      select: { id: true },
    }),
  ).catch(() => [] as { id: bigint }[]);
  return notifyUsers(
    admins.map((a) => a.id),
    payload,
  );
}

/** Notify active users of one pharmacy holding any of `roles`. */
export async function notifyPharmacyUsers(
  pharmacyId: bigint | null,
  roles: string[],
  payload: NotificationPayload & { excludeUserId?: bigint | null },
): Promise<number> {
  if (!pharmacyId) return 0;
  const normalized = roles.map(normalizeRole);
  const users = await prisma.user.findMany({
    where: {
      pharmacyId,
      isActive: true,
      role: { in: normalized as never },
      ...(payload.excludeUserId ? { id: { not: payload.excludeUserId } } : {}),
    },
    select: { id: true },
  });
  const rest = { ...payload };
  delete rest.excludeUserId;
  return notifyUsers(
    users.map((u) => u.id),
    { ...rest, pharmacyId },
  );
}

// ---------------------------------------------------------------------------
// Stock-level crossings
// ---------------------------------------------------------------------------

export interface StockCrossing {
  productId: bigint;
  productName: string;
  pharmacyId: bigint | null;
  previousQuantity: number;
  newQuantity: number;
  excludeUserId?: bigint | null;
}

export function stockCrossing(
  previousQuantity: number,
  newQuantity: number,
): "out" | "low" | null {
  if (previousQuantity > 0 && newQuantity === 0) return "out";
  if (
    previousQuantity > LOW_STOCK_THRESHOLD &&
    newQuantity <= LOW_STOCK_THRESHOLD &&
    newQuantity > 0
  ) {
    return "low";
  }
  return null;
}

/** Alert the pharmacy's managers when a sale/adjustment crosses a threshold. */
export async function notifyStockLevelCrossing(
  crossing: StockCrossing,
): Promise<void> {
  const kind = stockCrossing(crossing.previousQuantity, crossing.newQuantity);
  if (!kind || !crossing.pharmacyId) return;
  const isOut = kind === "out";
  const dateKey = new Date().toISOString().slice(0, 10);
  await notifyPharmacyUsers(crossing.pharmacyId, ["manager"], {
    type: isOut ? "STOCK_OUT" : "LOW_STOCK",
    severity: isOut ? "critical" : "warning",
    title: isOut
      ? `${crossing.productName} is out of stock`
      : `${crossing.productName} is running low`,
    body: isOut
      ? `"${crossing.productName}" just sold out at this pharmacy.`
      : `"${crossing.productName}" dropped to ${crossing.newQuantity} unit(s) (threshold ${LOW_STOCK_THRESHOLD}).`,
    linkPath: `/medicines/${crossing.productId.toString()}`,
    entityType: "MEDICINE",
    entityId: crossing.productId.toString(),
    dedupeKeyBase: `${isOut ? "STOCK_OUT" : "LOW_STOCK"}:${crossing.productId.toString()}:${dateKey}`,
    excludeUserId: crossing.excludeUserId ?? null,
  }).catch(() => undefined);
}

/** Notify a pharmacy's managers that medicine/stock was added by someone. */
export async function notifyManagersStockAdded(input: {
  medicineId: bigint;
  medicineName: string;
  pharmacyId: bigint | null;
  quantity: number;
  actorId: bigint;
  actorName?: string | null;
}): Promise<void> {
  if (!input.pharmacyId) return;
  await notifyPharmacyUsers(input.pharmacyId, ["manager"], {
    type: "STOCK_ADDED",
    severity: "info",
    title: "Stock added",
    body: `${input.quantity} unit(s) of "${input.medicineName}" were added${
      input.actorName ? ` by ${input.actorName}` : ""
    }.`,
    linkPath: `/medicines/${input.medicineId.toString()}`,
    entityType: "MEDICINE",
    entityId: input.medicineId.toString(),
    excludeUserId: input.actorId,
  }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Failed-login bursts (in-memory window)
// ---------------------------------------------------------------------------

export const FAILED_LOGIN_THRESHOLD = 5;
export const FAILED_LOGIN_WINDOW_MS = 10 * 60 * 1000;
const failedLogins = new Map<string, { times: number[]; notifiedAt: number }>();

/** Returns true once per window when an identifier crosses the threshold. */
export function recordFailedLoginAttempt(
  identifier: string,
  now = Date.now(),
): boolean {
  const key = identifier.trim().toLowerCase();
  if (!key) return false;
  // Bound the map against distributed guessing: occasionally drop stale keys.
  if (failedLogins.size > 500) {
    for (const [entryKey, entry] of failedLogins) {
      if (now - entry.times[entry.times.length - 1]! > FAILED_LOGIN_WINDOW_MS) {
        failedLogins.delete(entryKey);
      }
    }
  }
  const entry = failedLogins.get(key) ?? { times: [], notifiedAt: 0 };
  entry.times = entry.times.filter((t) => now - t <= FAILED_LOGIN_WINDOW_MS);
  entry.times.push(now);
  failedLogins.set(key, entry);
  if (
    entry.times.length >= FAILED_LOGIN_THRESHOLD &&
    now - entry.notifiedAt > FAILED_LOGIN_WINDOW_MS
  ) {
    entry.notifiedAt = now;
    return true;
  }
  return false;
}

export function clearFailedLoginAttempts(identifier: string): void {
  failedLogins.delete(identifier.trim().toLowerCase());
}

// ---------------------------------------------------------------------------
// Sweeps (sign-in fallbacks + daily cron)
// ---------------------------------------------------------------------------

let lastExpiredPurgeAt = 0;
const EXPIRED_PURGE_MIN_INTERVAL_MS = 10 * 60 * 1000;

export async function deleteExpiredNotifications(now = new Date()): Promise<void> {
  const nowMs = now.getTime();
  if (nowMs - lastExpiredPurgeAt < EXPIRED_PURGE_MIN_INTERVAL_MS) return;
  lastExpiredPurgeAt = nowMs;
  try {
    await prisma.notification.deleteMany({
      where: { createdAt: { lt: new Date(nowMs - NOTIFICATION_TTL_MS) } },
    });
  } catch {
    lastExpiredPurgeAt = 0;
  }
}

/**
 * Fast pre-check for deduped digest sweeps. Returns true when a broadcast
 * with this unique key already exists so callers can skip their aggregate
 * queries entirely on subsequent sign-ins.
 */
async function digestAlreadySent(dedupeKey: string): Promise<boolean> {
  try {
    const existing = await prisma.notification.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    return Boolean(existing);
  } catch (error) {
    if (isMissingNotificationTable(error)) return false;
    return false;
  }
}

/** Subscription expiry notices (3 days / 24 hours) for pharmacy staff. */
export async function sweepSubscriptionExpiry(user: {
  id: bigint;
  role: string;
  pharmacyId: bigint | null;
}): Promise<void> {
  if (!user.pharmacyId) return;
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "dispenser") return;
  const pharmacy = await prisma.pharmacy.findUnique({
    where: { id: user.pharmacyId },
    select: {
      subscriptionStartAt: true,
      subscriptionEndAt: true,
      subscriptionBonusDays: true,
    },
  });
  if (!pharmacy) return;
  const threshold = subscriptionNotice({
    startAt: pharmacy.subscriptionStartAt,
    endAt: pharmacy.subscriptionEndAt,
    bonusDays: pharmacy.subscriptionBonusDays,
  });
  if (!threshold) return;
  const effectiveEnd = effectiveSubscriptionEnd(
    pharmacy.subscriptionEndAt,
    pharmacy.subscriptionBonusDays,
  );
  if (!effectiveEnd) return;
  await createNotification({
    recipientId: user.id,
    pharmacyId: user.pharmacyId,
    type: "SUBSCRIPTION_EXPIRY",
    severity: threshold === "24h" ? "critical" : "warning",
    title:
      threshold === "24h"
        ? "Pharmacy subscription ends within 24 hours"
        : "Pharmacy subscription ends within 3 days",
    body: `Access for this pharmacy ends on ${formatBusinessDateTime(effectiveEnd)}. Ask an administrator to renew.`,
    linkPath: "/profile",
    dedupeKey: subscriptionNoticeDedupeKey(
      user.pharmacyId,
      threshold,
      effectiveEnd,
    ),
    dedupeOnce: true,
  }).catch(() => undefined);
}

function businessDateKey(date: Date): string {
  const p = getZonedParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Yesterday's consolidated sales digest for pharmacy staff (once per day). */
export async function sweepDailySalesDigest(user: {
  id: bigint;
  role: string;
  pharmacyId: bigint | null;
}): Promise<void> {
  if (!user.pharmacyId) return;
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "dispenser") return;
  const todayStart = startOfZonedDay(new Date());
  const yesterdayStart = addZonedDays(todayStart, -1);
  const dayKey = businessDateKey(yesterdayStart);
  const dedupeKey = `SALES_DIGEST:${user.pharmacyId.toString()}:${dayKey}`;
  if (await digestAlreadySent(dedupeKey)) return;
  const [count, total] = await Promise.all([
    prisma.sale.count({
      where: {
        createdAt: { gte: yesterdayStart, lt: todayStart },
        status: { not: "cancelled" },
        user: { pharmacyId: user.pharmacyId },
      },
    }),
    prisma.sale.aggregate({
      where: {
        createdAt: { gte: yesterdayStart, lt: todayStart },
        status: { not: "cancelled" },
        paymentConfirmed: true,
        user: { pharmacyId: user.pharmacyId },
      },
      _sum: { finalAmount: true },
    }),
  ]);
  if (count === 0) return;
  await createNotification({
    recipientId: user.id,
    pharmacyId: user.pharmacyId,
    type: "DAILY_SALES_DIGEST",
    severity: "info",
    title: `Yesterday at ${formatBusinessDate(yesterdayStart)}`,
    body: `${count} sale(s) totalling ${formatMoney(total._sum.finalAmount?.toString() ?? 0)} were confirmed yesterday.`,
    linkPath: "/reports",
    entityType: "PHARMACY",
    entityId: user.pharmacyId.toString(),
    dedupeKey,
    dedupeOnce: true,
  }).catch(() => undefined);
}

/** Morning low-stock summary (once per day per recipient). */
export async function sweepDailyLowStockDigest(user: {
  id: bigint;
  role: string;
  pharmacyId: bigint | null;
}): Promise<void> {
  if (!user.pharmacyId) return;
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "dispenser") return;
  const dedupeKey = `LOW_STOCK_DIGEST:${user.id.toString()}:${businessDateKey(new Date())}`;
  if (await digestAlreadySent(dedupeKey)) return;
  const lowCount = await prisma.medicine.count({
    where: {
      pharmacyId: user.pharmacyId,
      isActive: true,
      quantity: { lte: LOW_STOCK_THRESHOLD },
    },
  });
  if (lowCount === 0) return;
  await createNotification({
    recipientId: user.id,
    pharmacyId: user.pharmacyId,
    type: "LOW_STOCK_DIGEST",
    severity: "warning",
    title: `${lowCount} medicine(s) at or below ${LOW_STOCK_THRESHOLD} units`,
    body: `${lowCount} active medicine(s) at your pharmacy are at or below the low-stock threshold. Review stock today.`,
    linkPath: "/stock/movements",
    dedupeKey,
    dedupeOnce: true,
  }).catch(() => undefined);
}

/** Morning expiry summary: expired stock plus stock expiring soon. */
export async function sweepDailyExpiryDigest(user: {
  id: bigint;
  role: string;
  pharmacyId: bigint | null;
}): Promise<void> {
  if (!user.pharmacyId) return;
  const role = normalizeRole(user.role);
  if (role !== "manager" && role !== "dispenser") return;
  const now = new Date();
  const dedupeKey = `EXPIRY_DIGEST:${user.id.toString()}:${businessDateKey(now)}`;
  if (await digestAlreadySent(dedupeKey)) return;
  const soon = new Date(now.getTime() + EXPIRY_WARNING_DAYS * 86_400_000);
  const [expired, expiring] = await Promise.all([
    prisma.medicine.count({
      where: {
        pharmacyId: user.pharmacyId,
        isActive: true,
        expiryDate: { lt: now },
      },
    }),
    prisma.medicine.count({
      where: {
        pharmacyId: user.pharmacyId,
        isActive: true,
        expiryDate: { gte: now, lte: soon },
      },
    }),
  ]);
  if (expired === 0 && expiring === 0) return;
  await createNotification({
    recipientId: user.id,
    pharmacyId: user.pharmacyId,
    type: "EXPIRY_DIGEST",
    severity: expired > 0 ? "critical" : "warning",
    title: `${expired} expired · ${expiring} expiring within ${EXPIRY_WARNING_DAYS} days`,
    body:
      expired > 0
        ? `${expired} medicine(s) at your pharmacy are already expired and ${expiring} expire within ${EXPIRY_WARNING_DAYS} days. Pull expired stock today.`
        : `${expiring} medicine(s) at your pharmacy expire within ${EXPIRY_WARNING_DAYS} days. Plan usage or return them to the supplier.`,
    linkPath: "/medicines/expired",
    dedupeKey,
    dedupeOnce: true,
  }).catch(() => undefined);
}

/** Dead-stock summary for managers: in stock but unsold for a long time. */
export async function sweepDeadStockDigest(user: {
  id: bigint;
  role: string;
  pharmacyId: bigint | null;
}): Promise<void> {
  if (!user.pharmacyId) return;
  if (normalizeRole(user.role) !== "manager") return;
  const dedupeKey = `DEAD_STOCK_DIGEST:${user.id.toString()}:${businessDateKey(new Date())}`;
  if (await digestAlreadySent(dedupeKey)) return;
  const cutoff = new Date(Date.now() - DEAD_STOCK_DAYS * 86_400_000);
  const rows = await prisma.$queryRaw<Array<{ dead_count: number }>>`
    SELECT COUNT(*)::int AS dead_count
    FROM pharmgo_medicine m
    WHERE m.pharmacy_id = ${user.pharmacyId}
      AND m.is_active = true
      AND m.quantity > 0
      AND NOT EXISTS (
        SELECT 1
        FROM pharmgo_saleitem si
        JOIN pharmgo_sale s ON s.id = si.sale_id
        WHERE si.medicine_id = m.id
          AND si.created_at >= ${cutoff}
          AND s.status <> 'cancelled'
      )
  `.catch(() => [] as Array<{ dead_count: number }>);
  const deadCount = rows[0]?.dead_count ?? 0;
  if (deadCount === 0) return;
  await createNotification({
    recipientId: user.id,
    pharmacyId: user.pharmacyId,
    type: "DEAD_STOCK_DIGEST",
    severity: "info",
    title: `${deadCount} medicine(s) with no sales in ${DEAD_STOCK_DAYS} days`,
    body: `${deadCount} in-stock medicine(s) at your pharmacy have not sold in ${DEAD_STOCK_DAYS} days. Review the dead-stock report and discount or return them.`,
    linkPath: "/reports",
    dedupeKey,
    dedupeOnce: true,
  }).catch(() => undefined);
}

export function isLargeDiscount(subtotal: number, discount: number): boolean {
  if (subtotal <= 0 || discount <= 0) return false;
  return (discount / subtotal) * 100 >= LARGE_DISCOUNT_THRESHOLD_PCT;
}

/** Admins are alerted once when a pharmacy's subscription actually ends. */
export async function sweepEndedSubscriptionAdminAlerts(user: {
  id: bigint;
  role: string;
}): Promise<void> {
  if (normalizeRole(user.role) !== "admin") return;
  const now = new Date();
  const ended = await runUnrestricted(() =>
    prisma.pharmacy.findMany({
      where: {
        subscriptionEndAt: { not: null },
      },
      select: {
        id: true,
        name: true,
        subscriptionEndAt: true,
        subscriptionBonusDays: true,
      },
    }),
  ).catch(() => [] as { id: bigint; name: string; subscriptionEndAt: Date | null; subscriptionBonusDays: number }[]);
  const due = ended
    .map((pharmacy) => ({
      pharmacy,
      effectiveEnd: effectiveSubscriptionEnd(
        pharmacy.subscriptionEndAt,
        pharmacy.subscriptionBonusDays,
      ),
    }))
    .filter(
      (entry): entry is { pharmacy: (typeof ended)[number]; effectiveEnd: Date } =>
        Boolean(entry.effectiveEnd && now.getTime() >= entry.effectiveEnd.getTime()),
    )
    .map((entry) => ({
      ...entry,
      dedupeKey: `SUBSCRIPTION_ENDED:${entry.pharmacy.id.toString()}:${entry.effectiveEnd.toISOString()}`,
    }));
  if (due.length === 0) return;
  // Skip alerts that were already persisted in one batch lookup.
  const existing = await runUnrestricted(() =>
    prisma.notification.findMany({
      where: { dedupeKey: { in: due.map((entry) => entry.dedupeKey) } },
      select: { dedupeKey: true },
    }),
  ).catch(() => [] as { dedupeKey: string | null }[]);
  const existingKeys = new Set(existing.map((row) => row.dedupeKey));
  await Promise.all(
    due
      .filter((entry) => !existingKeys.has(entry.dedupeKey))
      .map(({ pharmacy, effectiveEnd, dedupeKey }) =>
        createNotification({
          recipientId: user.id,
          pharmacyId: pharmacy.id,
          type: "SUBSCRIPTION_ENDED",
          severity: "critical",
          title: `${pharmacy.name} subscription ended`,
          body: `Staff access for "${pharmacy.name}" ended on ${formatBusinessDateTime(effectiveEnd)}. Set a new window to restore sign-in.`,
          linkPath: `/pharmacies/${pharmacy.id.toString()}`,
          entityType: "PHARMACY",
          entityId: pharmacy.id.toString(),
          dedupeKey,
          dedupeOnce: true,
        }).catch(() => undefined),
      ),
  );
}

/** Weekly cross-pharmacy summary for admins (Mondays, business timezone). */
export async function sweepWeeklyAdminDigest(user: {
  id: bigint;
  role: string;
}): Promise<void> {
  if (normalizeRole(user.role) !== "admin") return;
  const parts = getZonedParts(new Date());
  const weekday = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).getUTCDay();
  if (weekday !== 1) return; // Mondays only
  const weekStart = startOfZonedWeek(new Date());
  const dedupeKey = `WEEKLY_DIGEST:${user.id.toString()}:${businessDateKey(weekStart)}`;
  if (await digestAlreadySent(dedupeKey)) return;
  const [pharmacyCount, salesCount] = await Promise.all([
    prisma.pharmacy.count().catch(() => 0),
    prisma.sale.count({
      where: { createdAt: { gte: weekStart }, status: { not: "cancelled" } },
    }),
  ]);
  await createNotification({
    recipientId: user.id,
    type: "WEEKLY_ADMIN_DIGEST",
    severity: "info",
    title: "Weekly platform summary",
    body: `${pharmacyCount} pharmacist(s) registered; ${salesCount} sale(s) this week so far across all pharmacies.`,
    linkPath: "/admin",
    dedupeKey,
    dedupeOnce: true,
  }).catch(() => undefined);
}

export { BUSINESS_TIME_ZONE };
