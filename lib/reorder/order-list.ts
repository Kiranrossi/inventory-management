import { formatNumber, formatQty } from "@/lib/format";
import type { StockStatus } from "@/lib/products/status";
import type { StockUnit } from "@/lib/products/units";

export type ReorderItem = {
  id: number;
  name: string;
  categoryName: string;
  unit: StockUnit;
  onHand: number;
  minLevel: number;
  status: StockStatus;
  /** What to order; starts at the suggestion and can be changed. */
  orderQty: number;
};

/**
 * Suggested order: bring stock back up to the alert level, plus the usual
 * order quantity (or one more alert level's worth if none is set).
 * Mirrors suggested_order_qty in the product_overview view.
 */
export function suggestedOrderQty(onHand: number, minLevel: number, reorderQty: number | null): number {
  return Math.max(minLevel - onHand, 0) + (reorderQty ?? minLevel);
}

/** Edge bands are ordered in metres, everything else in its stock unit. */
export function orderAmount(qty: number, unit: StockUnit): string {
  return unit === "mm" ? `${formatNumber(Math.round((qty / 1000) * 100) / 100)} m` : formatQty(qty, unit);
}

/** Plain-text order list, ready to paste into WhatsApp or an email. */
export function orderMessage(items: ReorderItem[], { business, date }: { business: string; date: Date }): string {
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
  const byCategory = new Map<string, ReorderItem[]>();
  for (const item of items) byCategory.set(item.categoryName, [...(byCategory.get(item.categoryName) ?? []), item]);

  const lines = [`*Order list – ${business}*`, day, ""];
  for (const [category, group] of byCategory) {
    lines.push(`*${category}*`);
    for (const item of group) lines.push(`• ${item.name}: ${orderAmount(item.orderQty, item.unit)}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}
