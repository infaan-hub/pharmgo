import { describe, expect, it } from "vitest";
import {
  buildDashboardBuckets,
  buildDashboardPeriod,
} from "@/lib/dashboard-range";
import {
  getZonedParts,
  startOfZonedDay,
  startOfZonedMonth,
  startOfZonedWeek,
  startOfZonedYear,
} from "@/lib/timezone";

// Africa/Dar_es_Salaam is UTC+3 year-round (no DST).
describe("business timezone (Africa/Dar_es_Salaam)", () => {
  it("reads wall-clock parts in the business zone", () => {
    // 22:30 UTC on Jan 15 is 01:30 on Jan 16 locally.
    const parts = getZonedParts(new Date("2026-01-15T22:30:00Z"));
    expect(parts).toMatchObject({ year: 2026, month: 1, day: 16, hour: 1, minute: 30 });
  });

  it("start of the business day is 21:00 UTC the previous evening", () => {
    const start = startOfZonedDay(new Date("2026-01-15T22:30:00Z"));
    expect(start.toISOString()).toBe("2026-01-15T21:00:00.000Z");
  });

  it("week starts on Monday 00:00 local", () => {
    // 2026-06-15 is a Monday; 2026-06-17 is a Wednesday.
    const wed = new Date("2026-06-17T08:00:00Z");
    expect(startOfZonedWeek(wed).toISOString()).toBe("2026-06-14T21:00:00.000Z");
    const mon = new Date("2026-06-15T08:00:00Z");
    expect(startOfZonedWeek(mon).toISOString()).toBe("2026-06-14T21:00:00.000Z");
  });

  it("month and year starts are local midnights", () => {
    const mid = new Date("2026-06-17T08:00:00Z");
    expect(startOfZonedMonth(mid).toISOString()).toBe("2026-05-31T21:00:00.000Z");
    expect(startOfZonedYear(mid).toISOString()).toBe("2025-12-31T21:00:00.000Z");
  });
});

describe("dashboard periods", () => {
  const now = new Date("2026-06-17T08:00:00Z");

  it("today spans the business day with 24 hourly buckets", () => {
    const period = buildDashboardPeriod("today", now);
    expect(period.end.getTime() - period.start.getTime()).toBe(24 * 3600_000);
    expect(buildDashboardBuckets(period)).toHaveLength(24);
  });

  it("week spans 7 days with 7 buckets; year spans 12 months", () => {
    const week = buildDashboardPeriod("week", now);
    expect(buildDashboardBuckets(week)).toHaveLength(7);
    const year = buildDashboardPeriod("year", now);
    expect(buildDashboardBuckets(year)).toHaveLength(12);
  });

  it("previous period is the equal-length window before start", () => {
    const period = buildDashboardPeriod("today", now);
    expect(period.previousEnd.getTime()).toBe(period.start.getTime());
    expect(period.previousStart.getTime()).toBe(
      period.start.getTime() - (period.end.getTime() - period.start.getTime()),
    );
  });
});
