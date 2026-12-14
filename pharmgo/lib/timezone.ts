// Business-timezone conversion helpers.
//
// The database stores timestamps in UTC. Reporting periods ("today", "this
// week") must be evaluated in the pharmacy's local timezone instead of the
// server's timezone, otherwise sales after 21:00 local time fall into the
// next UTC day. Tanzania has no daylight saving, but the conversion below
// remains correct for zones that do.

export const BUSINESS_TIME_ZONE = "Africa/Dar_es_Salaam";

export interface ZonedDateTimeParts {
  year: number;
  /** 1-12 */
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  second?: number;
  millisecond?: number;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Read a UTC instant's wall-clock parts in `timeZone`. */
export function getZonedParts(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    // Intl h23 emits hour "24" for midnight in some environments.
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset (ms) of `timeZone` east of UTC at the given instant. */
function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const p = getZonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Convert wall-clock parts in `timeZone` to a UTC instant. */
export function zonedDateTimeToUtc(
  parts: ZonedDateTimeParts,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const guess = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
    parts.millisecond ?? 0,
  );
  // Two passes converge even across DST transitions.
  let utc = guess - timeZoneOffsetMs(new Date(guess), timeZone);
  utc = guess - timeZoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

/** Start (00:00 local) of the zoned day containing `date`. */
export function startOfZonedDay(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const p = getZonedParts(date, timeZone);
  return zonedDateTimeToUtc(
    { year: p.year, month: p.month, day: p.day },
    timeZone,
  );
}

/** End (next midnight, exclusive) of the zoned day containing `date`. */
export function endOfZonedDay(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  return addZonedDays(startOfZonedDay(date, timeZone), 1, timeZone);
}

/** Add whole days in wall-clock terms (DST-safe), keeping the time of day. */
export function addZonedDays(
  date: Date,
  days: number,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const p = getZonedParts(date, timeZone);
  const shifted = new Date(
    Date.UTC(p.year, p.month - 1, p.day + days, p.hour, p.minute, p.second),
  );
  return zonedDateTimeToUtc(
    {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds(),
    },
    timeZone,
  );
}

/** Monday 00:00 local of the week containing `date`. */
export function startOfZonedWeek(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const dayStart = startOfZonedDay(date, timeZone);
  const p = getZonedParts(dayStart, timeZone);
  const weekday = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  return addZonedDays(dayStart, -daysSinceMonday, timeZone);
}

/** First day of the zoned month containing `date`. */
export function startOfZonedMonth(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const p = getZonedParts(date, timeZone);
  return zonedDateTimeToUtc(
    { year: p.year, month: p.month, day: 1 },
    timeZone,
  );
}

/** First day of the zoned year containing `date`. */
export function startOfZonedYear(
  date: Date,
  timeZone = BUSINESS_TIME_ZONE,
): Date {
  const p = getZonedParts(date, timeZone);
  return zonedDateTimeToUtc({ year: p.year, month: 1, day: 1 }, timeZone);
}
