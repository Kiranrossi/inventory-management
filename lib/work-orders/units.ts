import type { DocUnit } from "@/lib/parsing/infurnia";
import type { StockUnit } from "@/lib/products/units";

const COUNTED: StockUnit[] = ["sheet", "piece", "set"];

/**
 * Converts a quantity as printed in a work order to the product's stock unit.
 * Returns null when they can't be the same thing (e.g. a length in mm for a
 * product counted in sheets), so a wrong match is caught before deducting.
 */
export function toStockQuantity(quantity: number, docUnit: DocUnit | string | null, productUnit: StockUnit): number | null {
  const unit = docUnit ?? "count";
  let value: number | null = null;
  if (unit === "count" && COUNTED.includes(productUnit)) value = quantity;
  else if (unit === "mm" && productUnit === "mm") value = quantity;
  else if (unit === "m" && productUnit === "mm") value = quantity * 1000;
  else if (unit === "ft" && productUnit === "mm") value = quantity * 304.8;
  return value === null ? null : Math.round(value * 1000) / 1000;
}

export function describeDocUnit(unit: DocUnit | string | null): string {
  return unit === "mm" ? "mm" : unit === "m" ? "m" : unit === "ft" ? "ft" : "";
}
