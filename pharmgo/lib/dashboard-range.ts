import {
  addZonedDays,
  getZonedParts,
  startOfZonedDay,
  startOfZonedMonth,
  startOfZonedWeek,
  startOfZonedYear,
  zonedDateTimeToUtc,
} from "@/lib/timezone";

export type DashboardRange = "today" | "week" | "month" | "year";

export const DASHBOARD_RANGE_OPTIONS: Array<{
  key: DashboardRange;
  label: string;
}> = [
  { key: "today", label: "Today" },
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "year", label: "Year" },
];

export function isDashboardRange(value: string): value is DashboardRange {
  return value === "today" || value === "week" || value === "month" || value === "year";
}

export interface DashboardPeriod {
  range: DashboardRange;
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
}

export function buildDashboardPeriod(
  range: DashboardRange,
  now = new Date(),
): DashboardPeriod {
  let start: Date;
  let end: Date;
  switch (range) {
    case "today":
      start = startOfZonedDay(now);
      end = addZonedDays(start, 1);
      break;
    case "week":
      start = startOfZonedWeek(now);
      end = addZonedDays(start, 7);
      break;
    case "month":
      start = startOfZonedMonth(now);
      const p = getZonedParts(now);
      end = zonedDateTimeToUtc({ year: p.month === 12 ? p.year + 1 : p.year, month: p.month === 12 ? 1 : p.month + 1, day: 1 });
      break;
    case "year":
      start = startOfZonedYear(now);
      end = zonedDateTimeToUtc({ year: getZonedParts(now).year + 1, month: 1, day: 1 });
      break;
  }
  const spanMs = end.getTime() - start.getTime();
  return {
    range,
    start,
    end,
    previousStart: new Date(start.getTime() - spanMs),
    previousEnd: start,
  };
}

export interface PeriodBucket {
  label: string;
  start: Date;
  end: Date;
}

/** Chart buckets for a period: hours for today, days for week/month, months for year. */
export function buildDashboardBuckets(period: DashboardPeriod): PeriodBucket[] {
  const buckets: PeriodBucket[] = [];
  const { start, end, range } = period;

  if (range === "today") {
    for (let h = 0; h < 24; h++) {
      const bStart = new Date(start.getTime() + h * 3600_000);
      const bEnd = new Date(bStart.getTime() + 3600_000);
      if (bStart >= end) break;
      buckets.push({
        label: `${String(h).padStart(2, "0")}:00`,
        start: bStart,
        end: bEnd,
      });
    }
    return buckets;
  }

  if (range === "year") {
    const year = getZonedParts(start).year;
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (let m = 1; m <= 12; m++) {
      const bStart = zonedDateTimeToUtc({ year, month: m, day: 1 });
      const bEnd = zonedDateTimeToUtc({
        year: m === 12 ? year + 1 : year,
        month: m === 12 ? 1 : m + 1,
        day: 1,
      });
      buckets.push({ label: monthNames[m - 1]!, start: bStart, end: bEnd });
    }
    return buckets;
  }

  // week / month: one bucket per business day.
  let cursor = start;
  while (cursor.getTime() < end.getTime()) {
    const p = getZonedParts(cursor);
    buckets.push({
      label: `${p.day} ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][p.month - 1]}`,
      start: cursor,
      end: addZonedDays(cursor, 1),
    });
    cursor = addZonedDays(cursor, 1);
  }
  return buckets;
}
