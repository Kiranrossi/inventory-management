/**
 * Reads the "Raw Materials List" PDF that Infurnia exports for a work order.
 *
 * The PDF has real text, so instead of guessing from a flat text dump we use
 * each piece of text's position on the page:
 *   - a section starts at a heading like "Core Materials (3)" (the number is
 *     the row count, which we check afterwards);
 *   - the next row of bold labels is the table header; its labels give the
 *     column positions;
 *   - every row starts with its number in the "No." column; text belongs to
 *     the row whose number is closest vertically, and to the column whose
 *     label is closest horizontally.
 * Sections without a Quantity or Length column (e.g. "List of Units
 * considered for output") are not materials and are skipped.
 */

export type TextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
};

/** "count" = sheets / pieces as printed; the product decides which. */
export type DocUnit = "count" | "mm" | "m";

export type ParsedLine = {
  section: string;
  lineNo: number;
  name: string;
  modelNo: string | null;
  erpCode: string | null;
  brand: string | null;
  dimension: string | null;
  /** null when the quantity cell couldn't be read; the reviewer fixes it. */
  quantity: number | null;
  unit: DocUnit;
  rawQuantity: string;
};

export type ParsedSection = { title: string; expectedRows: number | null; lines: ParsedLine[] };

export type ParsedWorkOrder = {
  parser: "infurnia-v1";
  woNumber: string | null;
  woName: string | null;
  clientName: string | null;
  /** When Infurnia produced the file (taken as India time). */
  producedAt: string | null;
  sections: ParsedSection[];
  lines: ParsedLine[];
  warnings: string[];
};

type ColumnKind = "no" | "name" | "dimension" | "erp" | "model" | "brand" | "quantity" | "length" | "other";
type Column = { kind: ColumnKind; label: string; center: number };
type Section = { title: string; expectedRows: number | null; columns: Column[] | null; lines: ParsedLine[]; isMaterials: boolean };

const FOOTER = /WO Number:\s*(.*?)\s*\|\s*WO Name:\s*(.*?)\s*\|\s*Client Name:\s*(.*?)\s*\|\s*Timestamp:\s*(\d{1,2})\/(\d{1,2})\/(\d{4}):?\s*(\d{1,2}):(\d{2}):(\d{2})/;
const HEADING = /^(.*\S)\s*\((\d+)\)$/;
const NOISE = [/^Page \d+ of \d+$/, /^Output by$/, /^Raw Materials List$/, /^Work Order:/, /^Client:/, /WO Number:/];

const center = (item: TextItem) => item.x + item.width / 2;
const clean = (text: string) => text.replace(/\s+/g, " ").trim();

function columnKind(label: string): ColumnKind {
  const l = label.toLowerCase().replace(/\s+/g, " ");
  if (/^n ?o\.?$/.test(l) || l === "s.no" || l === "sl no") return "no";
  if (l.startsWith("model")) return "model";
  if (l.startsWith("erp")) return "erp";
  if (l.startsWith("brand")) return "brand";
  if (l.startsWith("dimension") || l === "size") return "dimension";
  if (l.startsWith("quantity") || l === "qty") return "quantity";
  if (l.startsWith("length")) return "length";
  if (/(material|name|item|description)$/.test(l)) return "name";
  return "other";
}

/** Merges header label pieces that sit in the same column ("N" above "o."). */
function readColumns(headerItems: TextItem[]): Column[] {
  const groups: TextItem[][] = [];
  for (const item of [...headerItems].sort((a, b) => center(a) - center(b))) {
    const last = groups.at(-1);
    if (last && Math.abs(center(last[0]) - center(item)) < 12) last.push(item);
    else groups.push([item]);
  }
  return groups.map((group) => {
    const label = clean(group.sort((a, b) => b.y - a.y || a.x - b.x).map((i) => i.str).join(" "));
    return { kind: columnKind(label), label, center: group.reduce((sum, i) => sum + center(i), 0) / group.length };
  });
}

function parseQuantity(text: string, column: "quantity" | "length"): { value: number | null; unit: DocUnit } {
  const match = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*([a-z]*)/i);
  if (!match) return { value: null, unit: column === "length" ? "mm" : "count" };
  const word = match[2].toLowerCase();
  const unit: DocUnit =
    column === "quantity" && !word ? "count" : /^(mm|millimet(re|er)s?)$/.test(word) ? "mm" : /^(m|met(re|er)s?)$/.test(word) ? "m" : column === "length" ? "mm" : "count";
  return { value: Number(match[1]), unit };
}

function parseFooter(text: string) {
  const m = text.match(FOOTER);
  if (!m) return null;
  const [, woNumber, woName, clientName, day, month, year, hour, minute, second] = m;
  const pad = (v: string) => v.padStart(2, "0");
  return {
    woNumber: clean(woNumber) || null,
    woName: clean(woName) || null,
    clientName: clean(clientName) || null,
    producedAt: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${minute}:${second}+05:30`,
  };
}

export function isInfurniaDocument(pages: TextItem[][]): boolean {
  const all = pages.flat();
  return all.some((i) => FOOTER.test(i.str)) || all.some((i) => i.str.trim() === "Raw Materials List");
}

export function parseInfurnia(pages: TextItem[][]): ParsedWorkOrder {
  const footer = pages.flat().map((i) => parseFooter(i.str)).find(Boolean) ?? null;
  const sections: Section[] = [];
  let current: Section | null = null;

  for (const page of pages) {
    const items = page
      .filter((i) => i.str.trim() !== "" && !NOISE.some((pattern) => pattern.test(i.str.trim())))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    if (items.length === 0) continue;

    // Body text is the most common font size; headers and headings are larger.
    const sizes = new Map<number, number>();
    for (const i of items) sizes.set(Math.round(i.fontSize * 10), (sizes.get(Math.round(i.fontSize * 10)) ?? 0) + 1);
    const bodySize = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0][0] / 10;

    // Split the page into runs: each heading starts a new section; text before
    // the first heading continues the previous page's section.
    const runs: { section: Section | null; items: TextItem[] }[] = [{ section: current, items: [] }];
    for (const item of items) {
      const heading = item.fontSize > bodySize + 1 ? clean(item.str).match(HEADING) : null;
      if (heading) {
        current = { title: heading[1], expectedRows: Number(heading[2]), columns: null, lines: [], isMaterials: false };
        sections.push(current);
        runs.push({ section: current, items: [] });
      } else {
        runs.at(-1)!.items.push(item);
      }
    }

    for (const run of runs) {
      if (!run.section || run.items.length === 0) continue;
      const section = run.section;
      const header = run.items.filter((i) => i.fontSize > bodySize + 0.4);
      const body = run.items.filter((i) => i.fontSize <= bodySize + 0.4);

      // A repeated header on a continuation page simply confirms the columns.
      if (header.length > 0) {
        section.columns = readColumns(header);
        section.isMaterials = section.columns.some((c) => c.kind === "quantity" || c.kind === "length");
      }
      if (!section.columns || !section.isMaterials) continue;
      readRows(section, section.columns, body);
    }
  }

  const materialSections = sections.filter((s) => s.isMaterials);
  const warnings: string[] = [];
  for (const s of materialSections) {
    if (s.expectedRows !== null && s.expectedRows !== s.lines.length) {
      warnings.push(`${s.title}: the document says ${s.expectedRows} rows, but ${s.lines.length} were read.`);
    }
    for (const line of s.lines) {
      if (line.quantity === null) warnings.push(`${s.title} row ${line.lineNo}: couldn't read the quantity "${line.rawQuantity}".`);
    }
  }

  return {
    parser: "infurnia-v1",
    woNumber: footer?.woNumber ?? null,
    woName: footer?.woName ?? null,
    clientName: footer?.clientName ?? null,
    producedAt: footer?.producedAt ?? null,
    sections: materialSections.map(({ title, expectedRows, lines }) => ({ title, expectedRows, lines })),
    lines: materialSections.flatMap((s) => s.lines),
    warnings,
  };
}

function readRows(section: Section, columns: Column[], body: TextItem[]) {
  const nearestColumn = (item: TextItem) =>
    columns.reduce((best, c) => (Math.abs(c.center - center(item)) < Math.abs(best.center - center(item)) ? c : best));

  const anchors = body.filter((i) => nearestColumn(i).kind === "no" && /^\d+$/.test(i.str.trim()));
  if (anchors.length === 0) return;

  const cells = anchors.map(() => new Map<ColumnKind, TextItem[]>());
  for (const item of body) {
    if (anchors.includes(item)) continue;
    let row = 0;
    for (let r = 1; r < anchors.length; r++) {
      if (Math.abs(anchors[r].y - item.y) < Math.abs(anchors[row].y - item.y)) row = r;
    }
    const kind = nearestColumn(item).kind;
    cells[row].set(kind, [...(cells[row].get(kind) ?? []), item]);
  }

  const text = (row: Map<ColumnKind, TextItem[]>, kind: ColumnKind) =>
    clean((row.get(kind) ?? []).sort((a, b) => b.y - a.y || a.x - b.x).map((i) => i.str).join(" ")) || null;

  anchors.forEach((anchor, index) => {
    const row = cells[index];
    const qtyColumn = columns.some((c) => c.kind === "quantity") ? "quantity" : "length";
    const rawQuantity = text(row, qtyColumn) ?? "";
    const { value, unit } = parseQuantity(rawQuantity, qtyColumn);
    const name = text(row, "name") ?? text(row, "model");
    if (!name) return;
    section.lines.push({
      section: section.title,
      lineNo: Number(anchor.str.trim()),
      name,
      modelNo: text(row, "model"),
      erpCode: text(row, "erp"),
      brand: text(row, "brand"),
      dimension: text(row, "dimension"),
      quantity: value,
      unit,
      rawQuantity,
    });
  });
}
