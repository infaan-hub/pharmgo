import { describe, expect, it } from "vitest";
import {
  effectiveSubscriptionEnd,
  isSubscriptionLoginAllowed,
  subscriptionNotice,
  subscriptionStatus,
} from "@/lib/subscription";

const DAY = 24 * 3600 * 1000;
const now = new Date("2026-06-15T10:00:00Z");

describe("subscription windows", () => {
  it("reports not-set when no window exists", () => {
    expect(
      subscriptionStatus({ startAt: null, endAt: null, bonusDays: 0 }, now),
    ).toBe("not-set");
    expect(
      isSubscriptionLoginAllowed({ startAt: null, endAt: null, bonusDays: 0 }, now),
    ).toBe(false);
  });

  it("is scheduled before the start date", () => {
    const window = {
      startAt: new Date(now.getTime() + DAY),
      endAt: new Date(now.getTime() + 30 * DAY),
      bonusDays: 0,
    };
    expect(subscriptionStatus(window, now)).toBe("scheduled");
    expect(isSubscriptionLoginAllowed(window, now)).toBe(false);
  });

  it("is active inside the window, including bonus days", () => {
    const window = {
      startAt: new Date(now.getTime() - 10 * DAY),
      endAt: new Date(now.getTime() - DAY), // ended yesterday…
      bonusDays: 3, // …but bonus days keep it active
    };
    expect(subscriptionStatus(window, now)).toBe("active");
    expect(isSubscriptionLoginAllowed(window, now)).toBe(true);
  });

  it("ends after end + bonus days", () => {
    const window = {
      startAt: new Date(now.getTime() - 40 * DAY),
      endAt: new Date(now.getTime() - 10 * DAY),
      bonusDays: 3,
    };
    expect(subscriptionStatus(window, now)).toBe("ended");
    expect(effectiveSubscriptionEnd(window.endAt, window.bonusDays)?.getTime()).toBe(
      window.endAt.getTime() + 3 * DAY,
    );
  });

  it("raises 3-day then 24-hour notices as the end approaches", () => {
    const inTwoDays = {
      startAt: new Date(now.getTime() - DAY),
      endAt: new Date(now.getTime() + 2 * DAY),
      bonusDays: 0,
    };
    expect(subscriptionNotice(inTwoDays, now)).toBe("3d");
    const inOneHour = {
      ...inTwoDays,
      endAt: new Date(now.getTime() + 3600 * 1000),
    };
    expect(subscriptionNotice(inOneHour, now)).toBe("24h");
    const farAway = {
      ...inTwoDays,
      endAt: new Date(now.getTime() + 30 * DAY),
    };
    expect(subscriptionNotice(farAway, now)).toBeNull();
  });
});
