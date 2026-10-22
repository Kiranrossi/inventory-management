import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGenericTable } from "./generic";
import { readPdfText } from "./pdf";
import type { TextItem } from "./text";

const fixture = (...parts: string[]) => new Uint8Array(readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures", ...parts)));

describe("a material requisition from other software", () => {
  it("reads the header fields and every row, with units", async () => {
    const parsed = parseGenericTable(await readPdfText(fixture("other", "sample-material-requisition.pdf")));
    expect(parsed).not.toBeNull();
    expect(parsed).toMatchObject({
      parser: "generic-v1",
      woNumber: "MR-2026-0412",
      woName: "Wardrobe – Mehta Villa, Bedroom 2",
      producedAt: "2026-10-18T00:00:00+05:30",
    });
    expect(parsed!.lines.map((l) => [l.lineNo, l.name, l.quantity, l.unit])).toEqual([
      [1, "Century Club Prime BWP Ply 16mm", 6, "count"],
      [2, "BWP Ply 9mm Century Club Prime", 2, "count"],
      [3, "Laminate 6953 Harbor Grey 0.8mm", 4, "count"],
      [4, "Edge band Harbor Grey 6953, 2 x 22mm", 45, "m"],
      [5, "Wooden dowel 8 x 40", 120, "count"],
      [6, "Black screw 3.5 x 19", 250, "count"],
      [7, "Minifix cam with bolt", 40, "count"],
      [8, "Hettich soft-close hinge, 0 crank", 8, "count"],
      [9, "Wardrobe hanger rod (oval, SS)", 2, "count"],
      [10, "Fevicol SH adhesive", 1, "count"],
    ]);
    expect(parsed!.lines[7]).toMatchObject({ dimension: "110°" });
  });
});

describe("tables without a row number column", () => {
  const item = (str: string, x: number, y: number, width = str.length * 5): TextItem => ({ str, x, y, width, fontSize: 10 });

  it("anchors rows on the quantities and leaves out totals and notes", () => {
    const parsed = parseGenericTable([
      [
        item("Quotation", 40, 800),
        item("Particulars", 40, 700),
        item("Qty", 300, 700),
        item("Unit", 360, 700),
        item("18mm MR Ply", 40, 680),
        item("12", 305, 680),
        item("Sheets", 360, 680),
        item("Soft close channel", 40, 660),
        item("450mm", 40, 648),
        item("6", 305, 654),
        item("Pair", 360, 654),
        item("Total", 40, 634),
        item("18", 305, 634),
        item("Thank you for your business", 40, 560),
      ],
    ]);
    expect(parsed!.lines.map((l) => [l.name, l.quantity, l.unit])).toEqual([
      ["18mm MR Ply", 12, "count"],
      ["Soft close channel 450mm", 6, "count"],
    ]);
    expect(parsed!.woName).toBe("Quotation");
  });

  it("asks for a quantity when the unit isn't recognised", () => {
    const parsed = parseGenericTable([
      [item("Item", 40, 700), item("Qty", 300, 700), item("UOM", 360, 700), item("Glue", 40, 680), item("3", 305, 680), item("Dabba", 360, 680)],
    ]);
    expect(parsed!.lines[0]).toMatchObject({ name: "Glue", quantity: null });
    expect(parsed!.warnings.join(" ")).toContain("Dabba");
  });

  it("gives up cleanly when there is no table", () => {
    expect(parseGenericTable([[item("Dear sir, please send 10 sheets of ply", 40, 700)]])).toBeNull();
  });
});
