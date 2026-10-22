/**
 * Reads a materials table from any PDF that has real text (not a scan):
 * requisitions, BOMs or quotations from other software.
 *
 *   1. Find the header row: a line with a name-like label ("Item
 *      Description", "Material", "Particulars"…) and a quantity label ("Qty").
 *   2. The table runs down from there until a large vertical gap.
 *   3. Columns are found from where the text actually sits (each column's
 *      horizontal footprint), so left-, right- and centre-aligned tables
 *      all work. Each footprint takes the header label above it.
 *   4. Rows are anchored on the row number column, or on the quantities.
 *
 * Everything it reads is checked by a person before stock changes.
 */

import {
  clean,
  type DocUnit,
  groupLines,
  isoIndia,
  joinText,
  type ParsedLine,
  type ParsedWorkOrder,
  parseQuantity,
  type TextItem,
  unitFromWord,
} from "./text";

type Kind = "no" | "name" | "quantity" | "unit" | "size" | "brand" | "code" | "other";
type Label = { kind: Kind; text: string; x0: number; x1: number };

const LABELS: [RegExp, Kind][] = [
  [/^(s\.?\s?no\.?|sl\.?(\s?no\.?)?|sr\.?(\s?no\.?)?|no\.?|#|item\s?no\.?|line\s?no\.?)$/i, "no"],
  [/^(qty|qnty|quantity|req(uired)?\.?\s?(qty|quantity)|qty\.?\s?req(uired)?)\.?$/i, "quantity"],
  [/^(uom|u\.o\.m\.?|unit|units|u\/m)$/i, "unit"],
  [/^(brand|make)$/i, "brand"],
  [/^(item\s?code|code|sku|erp(\s?code)?|part\s?no\.?|model(\s?no\.?)?)$/i, "code"],
  [/^(spec(ification)?s?(\s?\/\s?size)?|size|dimensions?.*)$/i, "size"],
  [/(description|particulars|item(\s?name)?|material(\s?name)?|product(\s?name)?|sku\s?name|name)$/i, "name"],
];

const TOTAL_ROW = /^(sub\s?-?total|grand\s?total|total)\b/i;

function kindOf(text: string): Kind {
  return LABELS.find(([pattern]) => pattern.test(clean(text)))?.[1] ?? "other";
}

/** Joins label words that sit next to each other ("Item" "Description"). */
function readLabels(line: TextItem[]): Label[] {
  const groups: TextItem[][] = [];
  for (const item of line) {
    const last = groups.at(-1);
    const prev = last?.at(-1);
    if (prev && item.x - (prev.x + prev.width) < item.fontSize * 0.6) last!.push(item);
    else groups.push([item]);
  }
  return groups.map((group) => {
    const text = joinText(group);
    return { kind: kindOf(text), text, x0: group[0].x, x1: group.at(-1)!.x + group.at(-1)!.width };
  });
}

const isHeader = (labels: Label[]) => labels.some((l) => l.kind === "name") && labels.some((l) => l.kind === "quantity");

/** Merged horizontal ranges covered by text: one per column. */
function footprints(items: TextItem[]): [number, number][] {
  const spans = items.map((i) => [i.x, i.x + i.width] as [number, number]).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [x0, x1] of spans) {
    const last = merged.at(-1);
    if (last && x0 <= last[1] + 2) last[1] = Math.max(last[1], x1);
    else merged.push([x0, x1]);
  }
  return merged;
}

function labelFor(span: [number, number], labels: Label[]): Label {
  const overlap = (l: Label) => Math.min(span[1], l.x1) - Math.max(span[0], l.x0);
  const best = labels.reduce((a, b) => (overlap(b) > overlap(a) ? b : a));
  if (overlap(best) > 0) return best;
  const mid = (span[0] + span[1]) / 2;
  return labels.reduce((a, b) => (Math.abs((b.x0 + b.x1) / 2 - mid) < Math.abs((a.x0 + a.x1) / 2 - mid) ? b : a));
}

/** "Req. No:" + "MR-2026-0412" pairs from the lines above the table. */
function readFields(lines: TextItem[][]): Map<string, string> {
  const fields = new Map<string, string>();
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const piece = clean(line[i].str);
      const inline = piece.match(/^([A-Za-z .\/]+?)\s*:\s*(.+)$/);
      if (inline) fields.set(inline[1].toLowerCase(), inline[2]);
      else if (piece.endsWith(":") && line[i + 1] && !clean(line[i + 1].str).endsWith(":")) {
        fields.set(piece.slice(0, -1).trim().toLowerCase(), clean(line[i + 1].str));
      }
    }
  }
  return fields;
}

function pick(fields: Map<string, string>, pattern: RegExp): string | null {
  for (const [key, value] of fields) if (pattern.test(key)) return value;
  return null;
}

function parseDate(text: string | null): string | null {
  const m = text?.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  return m ? isoIndia(m[3], m[2], m[1]) : null;
}

export function parseGenericTable(pages: TextItem[][]): ParsedWorkOrder | null {
  const lines: ParsedLine[] = [];
  const warnings = ["This isn't an Infurnia export, so it was read as a general table. Check every line."];
  let fields = new Map<string, string>();
  let title: string | null = null;

  pages.forEach((page, pageIndex) => {
    const pageLines = groupLines(page.filter((i) => i.str.trim() !== ""));
    const headerIndex = pageLines.findIndex((line) => isHeader(readLabels(line)));
    if (headerIndex === -1) return;

    if (pageIndex === 0 || fields.size === 0) {
      fields = readFields(pageLines.slice(0, headerIndex));
      // Prefer a heading that says what the document is; else the largest text.
      const candidates = pageLines
        .slice(0, headerIndex)
        .map((line) => ({ text: joinText(line), size: Math.max(...line.map((i) => i.fontSize)) }))
        .filter((c) => !c.text.includes(":") && c.text.length > 3);
      title =
        candidates.find((c) => /requisition|quotation|indent|order|bill of materials|\bbom\b|estimate|material list/i.test(c.text))?.text ??
        [...candidates].sort((a, b) => b.size - a.size)[0]?.text ??
        null;
    }

    const labels = readLabels(pageLines[headerIndex]);
    const fontSize = pageLines[headerIndex][0].fontSize;

    // The table ends at the first big vertical gap (signatures, notes, stamps).
    const body: TextItem[][] = [];
    let previousY = pageLines[headerIndex][0].y;
    for (const line of pageLines.slice(headerIndex + 1)) {
      if (previousY - line[0].y > fontSize * 3.5 || isHeader(readLabels(line))) break;
      body.push(line);
      previousY = line[0].y;
    }
    const items = body.flat();
    if (items.length === 0) return;

    const columnOf = new Map<TextItem, Kind>();
    const spans = footprints(items);
    for (const item of items) {
      const span = spans.find(([x0, x1]) => item.x >= x0 - 0.5 && item.x <= x1)!;
      columnOf.set(item, labelFor(span, labels).kind);
    }

    const hasNumbers = items.some((i) => columnOf.get(i) === "no");
    const anchors = items.filter((i) =>
      hasNumbers ? columnOf.get(i) === "no" && /^\d+$/.test(i.str.trim()) : columnOf.get(i) === "quantity" && /\d/.test(i.str),
    );
    if (anchors.length === 0) return;

    // Group each column into cells (lines closer than the row padding), then
    // give each cell to the row whose anchor is nearest its middle.
    const spacing = anchors.slice(1).map((a, i) => anchors[i].y - a.y);
    const reach = Math.max(fontSize * 1.5, spacing.length ? (spacing.sort((a, b) => a - b)[Math.floor(spacing.length / 2)] * 0.6) : 0);
    const cells = anchors.map(() => new Map<Kind, TextItem[]>());
    const byKind = new Map<Kind, TextItem[]>();
    for (const item of items) {
      if (anchors.includes(item)) continue;
      const kind = columnOf.get(item)!;
      byKind.set(kind, [...(byKind.get(kind) ?? []), item]);
    }
    for (const [kind, columnItems] of byKind) {
      const blocks: TextItem[][] = [];
      const onAnchorLine = (i: TextItem) => anchors.some((a) => Math.abs(a.y - i.y) < 2);
      for (const item of columnItems.sort((a, b) => b.y - a.y || a.x - b.x)) {
        const block = blocks.at(-1);
        const last = block?.at(-1);
        // A line with its own row number / quantity always starts a new cell.
        const newRow = last && onAnchorLine(item) && Math.abs(last.y - item.y) >= 2;
        if (block && last && !newRow && Math.abs(last.y - item.y) < fontSize * 1.6) block.push(item);
        else blocks.push([item]);
      }
      for (const block of blocks) {
        const middle = (block[0].y + block.at(-1)!.y) / 2;
        let row = 0;
        for (let r = 1; r < anchors.length; r++) if (Math.abs(anchors[r].y - middle) < Math.abs(anchors[row].y - middle)) row = r;
        if (Math.abs(anchors[row].y - middle) <= reach) cells[row].set(kind, [...(cells[row].get(kind) ?? []), ...block]);
      }
    }

    anchors.forEach((anchor, index) => {
      const row = cells[index];
      const text = (kind: Kind) => joinText(row.get(kind) ?? []) || null;
      const name = text("name");
      if (!name || TOTAL_ROW.test(name)) return;

      const rawQuantity = hasNumbers ? (text("quantity") ?? "") : joinText([anchor, ...(row.get("quantity") ?? [])]);
      const unitText = text("unit");
      let quantity: number | null;
      let unit: DocUnit;
      if (unitText) {
        const fromColumn = unitFromWord(unitText);
        const parsed = parseQuantity(rawQuantity, fromColumn ?? "count");
        quantity = fromColumn ? parsed.value : null;
        unit = fromColumn ?? "count";
        if (!fromColumn) warnings.push(`Row ${index + 1}: unit “${unitText}” isn't recognised; enter the quantity by hand.`);
      } else {
        ({ value: quantity, unit } = parseQuantity(rawQuantity, "count"));
      }

      lines.push({
        section: "Items",
        lineNo: hasNumbers ? Number(anchor.str.trim()) : lines.length + 1,
        name,
        modelNo: text("code"),
        erpCode: null,
        brand: text("brand"),
        dimension: text("size"),
        quantity,
        unit,
        rawQuantity: unitText ? `${rawQuantity} ${unitText}` : rawQuantity,
      });
    });
  });

  if (lines.length === 0) return null;
  for (const line of lines) {
    if (line.quantity === null && !warnings.some((w) => w.includes(`“`))) {
      warnings.push(`Row ${line.lineNo}: couldn't read the quantity “${line.rawQuantity}”.`);
    }
  }

  const woNumber = pick(fields, /(req(uisition)?|work\s*order|w\.?\s?o|order|indent|job|po)\.?\s*(no|number|#)/);
  const project = pick(fields, /^(project|job|site)(\s*name)?$/);
  return {
    parser: "generic-v1",
    woNumber: woNumber ? clean(woNumber) : null,
    woName: project ? clean(project) : title ? clean(title) : null,
    clientName: pick(fields, /^(client|customer)(\s*name)?$/),
    producedAt: parseDate(pick(fields, /^date$/)),
    sections: [{ title: "Items", expectedRows: null, lines }],
    lines,
    warnings,
  };
}
