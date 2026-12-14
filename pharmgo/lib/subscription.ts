// Pharmacy subscription windows (admin-managed at /admin/pharmacies/<id>).
// Managers/dispensers can sign in only while the window — including bonus
// days — is active.

export interface SubscriptionWindow {
  startAt: Date | null;
  endAt: Date | null;
  bonusDays: number;
}

export type SubscriptionStatus = "not-set" | "scheduled" | "active" | "ended";

/** Effective end instant: end date plus bonus days (null when unset). */
export function effectiveSubscriptionEnd(
  endAt: Date | null,
  bonusDays: number,
): Date | null {
  if (!endAt) return null;
  return new Date(endAt.getTime() + bonusDays * 24 * 60 * 60 * 1000);
}

export function subscriptionStatus(
  window: SubscriptionWindow,
  now = new Date(),
): SubscriptionStatus {
  if (!window.startAt && !window.endAt) return "not-set";
  const effectiveEnd = effectiveSubscriptionEnd(window.endAt, window.bonusDays);
  if (effectiveEnd && now.getTime() >= effectiveEnd.getTime()) return "ended";
  if (window.startAt && now.getTime() < window.startAt.getTime()) {
    return "scheduled";
  }
  return "active";
}

export function isSubscriptionLoginAllowed(
  window: SubscriptionWindow,
  now = new Date(),
): boolean {
  return subscriptionStatus(window, now) === "active";
}

export type SubscriptionNoticeThreshold = "3d" | "24h";

/**
 * The next expiry notice due for an active window: "3d" once within 3 days
 * of the effective end, "24h" once within 24 hours. Null when not due.
 */
export function subscriptionNotice(
  window: SubscriptionWindow,
  now = new Date(),
): SubscriptionNoticeThreshold | null {
  if (subscriptionStatus(window, now) !== "active") return null;
  const effectiveEnd = effectiveSubscriptionEnd(window.endAt, window.bonusDays);
  if (!effectiveEnd) return null;
  const msLeft = effectiveEnd.getTime() - now.getTime();
  if (msLeft <= 24 * 60 * 60 * 1000) return "24h";
  if (msLeft <= 3 * 24 * 60 * 60 * 1000) return "3d";
  return null;
}

export function subscriptionNoticeDedupeKey(
  pharmacyId: bigint | string,
  threshold: SubscriptionNoticeThreshold,
  effectiveEnd: Date,
): string {
  return `SUBSCRIPTION_EXPIRY:${pharmacyId.toString()}:${threshold}:${effectiveEnd.toISOString()}`;
}
