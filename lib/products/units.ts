export const STOCK_UNITS = ["sheet", "mm", "piece", "set", "kg", "litre"] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

export const UNIT_OPTIONS: { value: StockUnit; label: string }[] = [
  { value: "sheet", label: "Sheets" },
  { value: "mm", label: "Millimetres (mm)" },
  { value: "piece", label: "Pieces" },
  { value: "set", label: "Sets" },
  { value: "kg", label: "Kilograms (kg)" },
  { value: "litre", label: "Litres" },
];

const SYNONYMS: Record<string, { unit: StockUnit; factor: number }> = {};
const add = (unit: StockUnit, factor: number, words: string[]) => {
  for (const word of words) SYNONYMS[word] = { unit, factor };
};
add("sheet", 1, ["sheet", "sheets", "sht", "shts", "board", "boards"]);
add("mm", 1, ["mm", "millimetre", "millimetres", "millimeter", "millimeters"]);
// Metres are accepted on import and converted, because edge bands are stocked in mm.
add("mm", 1000, ["m", "mtr", "mtrs", "metre", "metres", "meter", "meters"]);
add("piece", 1, ["piece", "pieces", "pc", "pcs", "nos", "no", "no.", "number", "numbers", "unit", "units", "each"]);
add("set", 1, ["set", "sets"]);
add("kg", 1, ["kg", "kgs", "kilogram", "kilograms"]);
add("litre", 1, ["l", "ltr", "ltrs", "litre", "litres", "liter", "liters"]);

/**
 * Reads a unit typed in a spreadsheet. `factor` converts a quantity in that
 * unit to the stock unit (e.g. 2.5 metres of edge band = 2500 mm).
 */
export function parseUnit(text: string | null | undefined): { unit: StockUnit; factor: number } | null {
  return SYNONYMS[(text ?? "").trim().toLowerCase()] ?? null;
}
