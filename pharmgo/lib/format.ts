import {
  BUSINESS_TIME_ZONE,
  addZonedDays,
  getZonedParts,
} from "@/lib/timezone";

/** TZS money formatting (whole shillings, no cents shown). */
export function formatMoney(value: number | string): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "TZS 0";
  return `TZS ${Math.round(n).toLocaleString("en-US")}`;
}

export function formatDecimal2(value: number | string): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "0.00";
  return n.toFixed(2);
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatBusinessDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

export function formatBusinessDateTime(
  date: Date | string | null | undefined,
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return dateTimeFmt.format(d);
}

const compactMoneyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "TZS",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Compact money (e.g. "TZS 1.2M") for KPI cells. */
export function formatMoneyCompact(
  value: number | string | null | undefined,
): string {
  const num =
    value === null || value === undefined
      ? 0
      : typeof value === "string"
        ? Number(value)
        : value;
  if (!Number.isFinite(num)) return "TZS 0";
  return compactMoneyFormatter.format(num).replace("TZS", "TZS");
}

/**
 * Exact currency for everyday values, compact only when a full amount
 * would not fit comfortably in a KPI cell. The exact figure remains
 * available in the element's title attribute.
 */
export function formatMoneyAdaptive(
  value: number | string | null | undefined,
): string {
  const num =
    value === null || value === undefined
      ? 0
      : typeof value === "string"
        ? Number(value)
        : value;
  if (!Number.isFinite(num)) return "TZS 0";
  return Math.abs(num) >= 1_000_000
    ? formatMoneyCompact(num)
    : formatMoney(num);
}

const countFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

export function formatCount(
  value: number | string | null | undefined,
): string {
  const num =
    value === null || value === undefined
      ? 0
      : typeof value === "string"
        ? Number(value)
        : value;
  if (!Number.isFinite(num)) return "0";
  return countFormatter.format(num);
}

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatBusinessTime(
  date: Date | string | null | undefined,
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return timeFmt.format(d);
}

function sameZonedDay(a: Date, b: Date): boolean {
  const left = getZonedParts(a);
  const right = getZonedParts(b);
  return left.year === right.year && left.month === right.month && left.day === right.day;
}

/** "just now" / "12 min ago" / "Today, 14:05" / "Yesterday, 09:30" / date. */
export function formatRelativeDateTime(
  value: string | Date | null | undefined,
  now: Date = new Date(),
): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 45_000) return "just now";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 6 && sameZonedDay(date, now)) {
    return `${hours} ${hours === 1 ? "hr" : "hrs"} ago`;
  }
  if (sameZonedDay(date, now)) return `Today, ${formatBusinessTime(date)}`;
  if (sameZonedDay(date, addZonedDays(now, -1))) {
    return `Yesterday, ${formatBusinessTime(date)}`;
  }
  return formatBusinessDateTime(date);
}

/** Compact relative time ("just now", "5m ago", "2h ago", "3d ago"). */
export function timeAgo(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatBusinessDate(d);
}
