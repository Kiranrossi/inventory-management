/** Shared building blocks for reading tables out of PDF text. */

export type TextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
};

/** "count" = sheets / pieces / sets as printed; the product decides which. */
export type DocUnit = "count" | "mm" | "m" | "ft" | "kg" | "litre";

export type ParsedLine = {
  section: string;
  lineNo: number;
  name: string;
  modelNo: string | null;
  erpCode: string | null;
  brand: string | null;
  dimension: string | null;
  /** null when the quantity couldn't be read; the reviewer enters it. */
  quantity: number | null;
  unit: DocUnit;
  rawQuantity: string;
};

export type ParsedSection = { title: string; expectedRows: number | null; lines: ParsedLine[] };

export type ParsedWorkOrder = {
  parser: "infurnia-v1" | "generic-v1";
  woNumber: string | null;
  woName: string | null;
  clientName: string | null;
  /** When the source software produced the file (taken as India time). */
  producedAt: string | null;
  sections: ParsedSection[];
  lines: ParsedLine[];
  warnings: string[];
};

export const clean = (text: string) => text.replace(/\s+/g, " ").trim();
export const center = (item: TextItem) => item.x + item.width / 2;

/**
 * Joins the text pieces of one cell: top line first, left to right. Pieces
 * that touch on the same line are glued without a space, because PDFs often
 * split a word around ligatures ("Mini" + "fi" + "x").
 */
export function joinText(items: TextItem[]): string {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  let out = "";
  let previous: TextItem | null = null;
  for (const item of sorted) {
    const sameLine = previous && Math.abs(previous.y - item.y) < 2;
    const touching = sameLine && item.x - (previous!.x + previous!.width) < item.fontSize * 0.15;
    out += previous && !touching ? ` ${item.str}` : item.str;
    previous = item;
  }
  return clean(out);
}

const UNIT_WORDS: [RegExp, DocUnit][] = [
  [/^(pcs?|pieces?|nos?|numbers?|sets?|units?|sheets?|shts?|boards?|each|ea|tins?|box(es)?|pkts?|packets?|bags?|rolls?|bundles?|pairs?)$/, "count"],
  [/^(mm|millimet(re|er)s?)$/, "mm"],
  [/^(m|mtrs?|rmt|met(re|er)s?)$/, "m"],
  [/^(ft|feet|foot|rft)$/, "ft"],
  [/^(kgs?|kilos?|kilograms?)$/, "kg"],
  [/^(l|ltrs?|lit(re|er)s?)$/, "litre"],
];

/** "Mtr" → m, "Nos" → count. null for a word we don't know. */
export function unitFromWord(word: string): DocUnit | null {
  const w = word.toLowerCase().replace(/[.\s]/g, "");
  return UNIT_WORDS.find(([pattern]) => pattern.test(w))?.[1] ?? null;
}

/**
 * "20" → 20; "19945.6000 millimetre" → mm; "2.297 foot" → ft; "22 set" →
 * count. An unknown unit word gives no quantity at all, so a person enters it
 * rather than the app guessing.
 */
export function parseQuantity(text: string, fallback: DocUnit): { value: number | null; unit: DocUnit } {
  const match = text.replace(/,/g, "").trim().match(/^(\d+(?:\.\d+)?)\s*([a-z. ]*)$/i);
  if (!match) return { value: null, unit: fallback };
  const word = match[2].trim();
  if (!word) return { value: Number(match[1]), unit: fallback };
  const unit = unitFromWord(word);
  return unit ? { value: Number(match[1]), unit } : { value: null, unit: fallback };
}

/** Text items on the same baseline, top of the page first. */
export function groupLines(items: TextItem[]): TextItem[][] {
  const lines: TextItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1);
    if (line && Math.abs(line[0].y - item.y) < 2) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

/** Indian time is assumed for dates printed without a zone. */
export function isoIndia(year: string, month: string, day: string, hour = "0", minute = "00", second = "00"): string {
  const pad = (v: string) => v.padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}+05:30`;
}
