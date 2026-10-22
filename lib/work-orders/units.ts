import type { DocUnit } from "@/lib/parsing/text";
import type { StockUnit } from "@/lib/products/units";

const COUNTED: string[] = ["count", "sheet", "piece", "set"];

/**
 * Converts a quantity as printed in a work order (or typed by hand, in a
 * product's own unit) to the product's stock unit. Returns null when they
 * can't be the same thing (e.g. a length in mm for a product counted in
 * sheets), so a wrong match is caught before deducting.
 */
export function toStockQuantity(quantity: number, docUnit: DocUnit | StockUnit | string | null, productUnit: StockUnit): number | null {
  const unit = docUnit ?? "count";
  let value: number | null = null;
  if (unit === productUnit) value = quantity;
  else if (COUNTED.includes(unit) && COUNTED.includes(productUnit)) value = quantity;
  else if (productUnit === "mm" && unit === "m") value = quantity * 1000;
  else if (productUnit === "mm" && unit === "ft") value = quantity * 304.8;
  return value === null ? null : Math.round(value * 1000) / 1000;
}
