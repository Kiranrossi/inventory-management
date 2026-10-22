import { readFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { buildPreview } from "./import-file";

describe("the product list carried over from the old app", () => {
  it("imports all 25 products, with edge bands in mm", () => {
    const csv = readFileSync(path.resolve(import.meta.dirname, "../../data/old-app-products.csv"), "utf8");
    const preview = buildPreview(Papa.parse<string[]>(csv, { skipEmptyLines: "greedy" }).data, new Set());
    expect(preview.rows.filter((r) => r.status !== "ready")).toEqual([]);
    expect(preview.ready).toHaveLength(25);
    expect(preview.ready.find((r) => r.name === "2 x 22 mm 6952 Off White Edgeband")).toMatchObject({
      unit: "mm",
      opening_qty: 400000,
      min_level: 80000,
    });
    expect(preview.ready.find((r) => r.name.startsWith("MH_Hinge"))?.name).toBe("MH_Hinge with 0 crank,Opening angle 105");
  });
});

const existing = new Set(["minifix"]);

describe("buildPreview", () => {
  it("finds the header below a title row and reads flexible column names", () => {
    const preview = buildPreview(
      [
        ["Modulr Homes stock list"],
        ["Item", "Group", "UOM", "Threshold", "Available Qty", "Brand"],
        ["8x40 Wooden Dowel", "Hardware", "pcs", "500", "1,553", ""],
      ],
      existing,
    );
    expect(preview.missingColumns).toEqual([]);
    expect(preview.ready).toEqual([
      {
        name: "8x40 Wooden Dowel",
        category: "Hardware",
        unit: "piece",
        min_level: 500,
        reorder_qty: null,
        opening_qty: 1553,
        brand: null,
        sheet_size: null,
        erp_code: null,
      },
    ]);
    expect(preview.rows[0].line).toBe(3);
  });

  it("converts metres to mm for edge bands", () => {
    const preview = buildPreview(
      [
        ["Name", "Category", "Unit", "Min level", "Quantity"],
        ["2 x 22 mm 6952 Off White Edgeband", "Edge bands", "m", 80, 400.5],
      ],
      existing,
    );
    expect(preview.ready[0]).toMatchObject({ unit: "mm", min_level: 80000, opening_qty: 400500 });
    expect(preview.rows[0].note).toBe("Converted from m to mm");
  });

  it("skips products already in the list and repeats within the file", () => {
    const preview = buildPreview(
      [
        ["Name", "Category", "Unit"],
        ["MINIFIX", "Hardware", "pcs"],
        ["Knob", "Hardware", "pcs"],
        ["knob ", "Hardware", "pcs"],
      ],
      existing,
    );
    expect(preview.rows.map((r) => r.status)).toEqual(["exists", "ready", "duplicate"]);
    expect(preview.ready).toHaveLength(1);
  });

  it("explains rows it can't use", () => {
    const preview = buildPreview(
      [
        ["Name", "Category", "Unit", "Quantity"],
        ["Hinge", "", "boxes", "-3"],
        ["", "Hardware", "pcs", "abc"],
      ],
      existing,
    );
    expect(preview.rows).toEqual([
      expect.objectContaining({
        status: "invalid",
        problems: ["No category", "Unknown unit “boxes”", "Quantity in stock isn't a number of 0 or more"],
      }),
      expect.objectContaining({
        status: "invalid",
        name: "(no name)",
        problems: ["No name", "Quantity in stock isn't a number of 0 or more"],
      }),
    ]);
    expect(preview.ready).toEqual([]);
  });

  it("reports missing required columns", () => {
    expect(buildPreview([["Name", "Qty"], ["Knob", 3]], existing).missingColumns).toEqual(["Category", "Unit"]);
    expect(buildPreview([["Foo", "Bar"]], existing).missingColumns).toEqual(["Name", "Category", "Unit"]);
  });
});
