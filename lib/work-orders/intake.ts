import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseGenericTable } from "@/lib/parsing/generic";
import { isInfurniaDocument, parseInfurnia } from "@/lib/parsing/infurnia";
import type { ParsedLine, ParsedWorkOrder } from "@/lib/parsing/text";
import { readPdfText } from "@/lib/parsing/pdf";
import type { StockUnit } from "@/lib/products/units";
import { toStockQuantity } from "./units";

export const WORK_ORDER_BUCKET = "work-orders";

export type DraftLine = {
  line_no: number;
  section: string;
  raw_text: string;
  raw_quantity: number | null;
  raw_unit: string;
  product_id: number | null;
  quantity: number | null;
  match_method: "exact" | "alias" | null;
};

export type Suggestion = { id: number; name: string; unit: StockUnit; score: number };
type MatchRow = { idx: number; product_id: number | null; method: "exact" | "alias" | null; candidates: Suggestion[] };

export class IntakeError extends Error {}

export function sha256Hex(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Matches a list of document wordings in one round trip. */
export async function matchTexts(supabase: SupabaseClient, texts: string[]): Promise<MatchRow[]> {
  if (texts.length === 0) return [];
  const { data, error } = await supabase.rpc("match_lines", { p_texts: texts });
  if (error) throw new Error(`Matching failed: ${error.message}`);
  return (data as MatchRow[]).sort((a, b) => a.idx - b.idx);
}

/**
 * Links each parsed line to a product: by its name first, then by the
 * "Model no" column. A match whose unit can't fit (mm vs sheets) is left for
 * the reviewer rather than guessed.
 */
export async function matchParsedLines(supabase: SupabaseClient, lines: ParsedLine[]): Promise<DraftLine[]> {
  const byName = await matchTexts(supabase, lines.map((l) => l.name));
  const needModel = lines.map((l, i) => (!byName[i]?.product_id && l.modelNo && l.modelNo !== l.name ? i : -1)).filter((i) => i >= 0);
  const byModel = await matchTexts(supabase, needModel.map((i) => lines[i].modelNo!));

  const matches = byName.map((m) => ({ productId: m.product_id, method: m.method }));
  needModel.forEach((lineIndex, k) => {
    if (byModel[k]?.product_id) matches[lineIndex] = { productId: byModel[k].product_id, method: byModel[k].method };
  });

  const productIds = [...new Set(matches.map((m) => m.productId).filter((id): id is number => id !== null))];
  const units = new Map<number, StockUnit>();
  if (productIds.length > 0) {
    const { data, error } = await supabase.from("products").select("id, unit").in("id", productIds);
    if (error) throw new Error(`Could not load products: ${error.message}`);
    for (const row of data) units.set(row.id, row.unit);
  }

  return lines.map((line, i) => {
    const { productId, method } = matches[i];
    const quantity =
      productId && line.quantity !== null ? toStockQuantity(line.quantity, line.unit, units.get(productId)!) : null;
    const matched = productId !== null && quantity !== null && quantity > 0;
    return {
      line_no: line.lineNo,
      section: line.section,
      raw_text: line.name,
      raw_quantity: line.quantity,
      raw_unit: line.unit,
      product_id: matched ? productId : null,
      quantity: matched ? quantity : null,
      match_method: matched ? method : null,
    };
  });
}

/**
 * Reads an uploaded PDF: Infurnia exports first, then any other table with
 * real text. When neither works (a scan, a photo, a letter) the result says
 * why, and the work order is typed in by hand with the PDF kept for reference.
 */
export async function parseWorkOrderPdf(
  data: Uint8Array,
): Promise<{ parsed: ParsedWorkOrder } | { parsed: null; reason: string }> {
  let pages;
  try {
    pages = await readPdfText(data);
  } catch {
    throw new IntakeError("This file couldn't be opened as a PDF. Check it opens on your computer and try again.");
  }
  if (pages.flat().every((i) => i.str.trim() === "")) {
    return { parsed: null, reason: "This PDF has no readable text (it may be a scan or a photo). Add the items by hand." };
  }
  if (isInfurniaDocument(pages)) {
    const parsed = parseInfurnia(pages);
    if (parsed.lines.length > 0) return { parsed };
  }
  const generic = parseGenericTable(pages);
  if (generic) return { parsed: generic };
  return {
    parsed: null,
    reason: "No table of items with quantities was found in this PDF. Add the items by hand; the PDF is kept for reference.",
  };
}
