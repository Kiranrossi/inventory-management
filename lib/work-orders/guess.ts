import type { Category } from "@/lib/products/queries";
import type { StockUnit } from "@/lib/products/units";

type LineLike = { section: string; rawUnit: string | null };

const key = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, "");

/** Lengths are stocked in mm; boards in sheets; everything else in pieces. */
export function guessUnit(line: LineLike): StockUnit {
  if (line.rawUnit === "mm" || line.rawUnit === "m" || line.rawUnit === "ft" || /edge/i.test(line.section)) return "mm";
  if (/core|finish|board|panel|laminate/i.test(line.section)) return "sheet";
  return "piece";
}

/** "Hardwares" → Hardware, "Edge Bands" → Edge bands. */
export function guessCategoryId(line: LineLike, categories: Category[]): number | undefined {
  return categories.find((c) => key(c.name) === key(line.section))?.id;
}
