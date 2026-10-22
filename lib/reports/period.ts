/**
 * Reporting periods. Short periods are shown per week, the year per month,
 * always in India time (weeks start on Monday, as in the database).
 */

export const PERIODS = {
  "30d": { label: "Last 30 days", bucket: "week", count: 5 },
  "90d": { label: "Last 3 months", bucket: "week", count: 13 },
  "12m": { label: "Last 12 months", bucket: "month", count: 12 },
} as const;

export type PeriodKey = keyof typeof PERIODS;
export type Bucket = { start: string; label: string };

export function parsePeriod(value: unknown): PeriodKey {
  return typeof value === "string" && value in PERIODS ? (value as PeriodKey) : "90d";
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Calendar date in India for a moment, as a UTC-midnight Date (date maths only). */
function indiaDate(moment: Date): Date {
  const shifted = new Date(moment.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const shortDay = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
const shortMonth = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short" });

function startOfBucket(day: Date, bucket: "week" | "month"): Date {
  if (bucket === "month") return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
  const weekday = (day.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(day.getTime() - weekday * 86_400_000);
}

/**
 * The moment the period starts, in India time: whole weeks or months,
 * counting the current one (e.g. this month and the 11 before it).
 */
export function periodStart(key: PeriodKey, now = new Date()): Date {
  const { bucket, count } = PERIODS[key];
  const current = startOfBucket(indiaDate(now), bucket);
  const first =
    bucket === "month"
      ? new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - (count - 1), 1))
      : new Date(current.getTime() - (count - 1) * 7 * 86_400_000);
  return new Date(first.getTime() - IST_OFFSET_MS);
}

/** Every week or month in the period, oldest first, including empty ones. */
export function periodBuckets(key: PeriodKey, now = new Date()): Bucket[] {
  const { bucket } = PERIODS[key];
  const last = startOfBucket(indiaDate(now), bucket);
  let cursor = indiaDate(new Date(periodStart(key, now).getTime() + IST_OFFSET_MS));
  const buckets: Bucket[] = [];
  while (cursor <= last) {
    buckets.push({ start: iso(cursor), label: bucket === "month" ? shortMonth.format(cursor) : shortDay.format(cursor) });
    cursor =
      bucket === "month"
        ? new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
        : new Date(cursor.getTime() + 7 * 86_400_000);
  }
  return buckets;
}

/** Days actually covered so far, for turning a total into a daily rate. */
export function periodDays(key: PeriodKey, now = new Date()): number {
  return Math.max(1, Math.round((now.getTime() - periodStart(key, now).getTime()) / 86_400_000));
}

/**
 * Days until stock runs out at the period's average daily use.
 * null when nothing was used (no rate to go on); 0 when already out.
 */
export function daysOfStockLeft(onHand: number, used: number, days: number): number | null {
  if (used <= 0) return null;
  if (onHand <= 0) return 0;
  return Math.floor(onHand / (used / days));
}
