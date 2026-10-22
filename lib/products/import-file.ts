import { normalizeItemName } from "@/lib/matching/normalize";
import type { ImportRow } from "./schema";
import { parseUnit } from "./units";

/**
 * Turns the cells of a spreadsheet (first sheet, or a CSV) into import rows,
 * and explains every row it can't use. Pure, so it runs in the browser for the
 * preview and is easy to test.
 */

type Column = "name" | "category" | "unit" | "min_level" | "reorder_qty" | "opening_qty" | "brand" | "sheet_size" | "erp_code";

const HEADERS: Record<Column, string[]> = {
  name: ["name", "product", "product name", "item", "item name", "material", "material name", "description"],
  category: ["category", "group", "type", "category name"],
  unit: ["unit", "units", "uom", "unit of measure", "counted in"],
  min_level: ["min", "min level", "minimum", "minimum level", "minimum stock", "threshold", "low stock threshold", "alert at", "reorder level"],
  reorder_qty: ["reorder qty", "reorder quantity", "order qty", "order quantity", "usual order quantity"],
  opening_qty: ["qty", "quantity", "opening", "opening stock", "opening qty", "current stock", "stock", "in stock", "on hand", "available", "available qty", "available quantity"],
  brand: ["brand", "make"],
  sheet_size: ["sheet size", "size", "dimension", "dimensions"],
  erp_code: ["erp", "erp code", "code", "sku", "item code"],
};

const REQUIRED: Column[] = ["name", "category", "unit"];

export const COLUMN_LABEL: Record<Column, string> = {
  name: "Name",
  category: "Category",
  unit: "Unit",
  min_level: "Minimum level",
  reorder_qty: "Reorder quantity",
  opening_qty: "Quantity in stock",
  brand: "Brand",
  sheet_size: "Sheet size",
  erp_code: "ERP code",
};

export type PreviewRow = {
  /** Row number as shown in Excel (1-based, counting the header). */
  line: number;
  name: string;
  status: "ready" | "exists" | "duplicate" | "invalid";
  problems: string[];
  note?: string;
  row?: ImportRow;
};

export type Preview = {
  rows: PreviewRow[];
  missingColumns: string[];
  ready: ImportRow[];
};

type Cell = string | number | boolean | Date | null | undefined;

const headerKey = (cell: Cell) =>
  String(cell ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const text = (cell: Cell) => String(cell ?? "").replace(/\s+/g, " ").trim();

/** Accepts 1553, "1,553", "5,00,000" and blanks (null). NaN means "not a number". */
function number(cell: Cell): number | null {
  if (typeof cell === "number") return cell;
  const raw = text(cell).replace(/[,\s]/g, "");
  if (raw === "") return null;
  return /^-?\d*\.?\d+$/.test(raw) ? Number(raw) : Number.NaN;
}

function findColumns(header: Cell[]): Partial<Record<Column, number>> {
  const columns: Partial<Record<Column, number>> = {};
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    for (const [column, names] of Object.entries(HEADERS) as [Column, string[]][]) {
      if (columns[column] === undefined && names.includes(key)) columns[column] = index;
    }
  });
  return columns;
}

export function buildPreview(table: Cell[][], existingKeys: ReadonlySet<string>): Preview {
  // The header is the first of the top rows that names a product column.
  const headerIndex = table.slice(0, 10).findIndex((row) => findColumns(row).name !== undefined);
  if (headerIndex === -1) {
    return { rows: [], missingColumns: REQUIRED.map((c) => COLUMN_LABEL[c]), ready: [] };
  }
  const columns = findColumns(table[headerIndex]);
  const missingColumns = REQUIRED.filter((c) => columns[c] === undefined).map((c) => COLUMN_LABEL[c]);
  if (missingColumns.length > 0) return { rows: [], missingColumns, ready: [] };

  const cell = (row: Cell[], column: Column) => (columns[column] === undefined ? undefined : row[columns[column]!]);
  const seen = new Set<string>();
  const rows: PreviewRow[] = [];

  table.slice(headerIndex + 1).forEach((cells, offset) => {
    if (cells.every((c) => text(c) === "")) return;

    const line = headerIndex + offset + 2;
    const name = text(cell(cells, "name"));
    const category = text(cell(cells, "category"));
    const unitText = text(cell(cells, "unit"));
    const unit = parseUnit(unitText);
    const problems: string[] = [];

    if (!name) problems.push("No name");
    if (!category) problems.push("No category");
    if (!unit) problems.push(unitText ? `Unknown unit “${unitText}”` : "No unit");

    const quantities = {
      min_level: number(cell(cells, "min_level")),
      reorder_qty: number(cell(cells, "reorder_qty")),
      opening_qty: number(cell(cells, "opening_qty")),
    };
    for (const [column, value] of Object.entries(quantities) as [keyof typeof quantities, number | null][]) {
      if (value !== null && (Number.isNaN(value) || value < 0)) problems.push(`${COLUMN_LABEL[column]} isn't a number of 0 or more`);
    }

    if (problems.length > 0 || !unit) {
      rows.push({ line, name: name || "(no name)", status: "invalid", problems });
      return;
    }

    const key = normalizeItemName(name);
    if (existingKeys.has(key)) {
      rows.push({ line, name, status: "exists", problems: [], note: "Already in your list, will be skipped" });
      return;
    }
    if (seen.has(key)) {
      rows.push({ line, name, status: "duplicate", problems: [], note: "Same product appears earlier in the file, will be skipped" });
      return;
    }
    seen.add(key);

    const convert = (value: number | null) => (value === null ? null : value * unit.factor);
    rows.push({
      line,
      name,
      status: "ready",
      problems: [],
      note: unit.factor !== 1 ? `Converted from ${unitText} to mm` : undefined,
      row: {
        name,
        category,
        unit: unit.unit,
        min_level: convert(quantities.min_level) ?? 0,
        reorder_qty: quantities.reorder_qty ? convert(quantities.reorder_qty) : null,
        opening_qty: convert(quantities.opening_qty) ?? 0,
        brand: text(cell(cells, "brand")) || null,
        sheet_size: text(cell(cells, "sheet_size")) || null,
        erp_code: text(cell(cells, "erp_code")) || null,
      },
    });
  });

  return { rows, missingColumns: [], ready: rows.flatMap((r) => (r.row ? [r.row] : [])) };
}
