import type { StockUnit } from "@/lib/products/units";

// Indian digit grouping (5,00,000) because that's how the workshop counts.
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const metres = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

const UNIT_WORDS: Record<StockUnit, [one: string, many: string]> = {
  sheet: ["sheet", "sheets"],
  mm: ["mm", "mm"],
  piece: ["pc", "pcs"],
  set: ["set", "sets"],
  kg: ["kg", "kg"],
  litre: ["litre", "litres"],
};

export function formatNumber(value: number): string {
  return number.format(value);
}

/** "35 sheets", "5,00,000 mm", "1 pc". */
export function formatQty(value: number, unit: StockUnit): string {
  const [one, many] = UNIT_WORDS[unit];
  return `${number.format(value)} ${Math.abs(value) === 1 ? one : many}`;
}

/** Edge bands are stocked in mm; show metres alongside so the number is easy to picture. */
export function metresHint(value: number, unit: StockUnit): string | null {
  return unit === "mm" ? `${metres.format(value / 1000)} m` : null;
}

// Always India time: the server runs in UTC, and so do some phones' settings.
export const TIME_ZONE = "Asia/Kolkata";

const dateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const dateOnly = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });

export function formatDate(value: string | Date): string {
  return dateOnly.format(typeof value === "string" ? new Date(value) : value);
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const relative = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

/** "5 minutes ago", "yesterday"; older than a week shows the date. */
export function formatRelative(iso: string, now = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86_400) return relative.format(Math.round(seconds / 86_400), "day");
  return formatDate(iso);
}
