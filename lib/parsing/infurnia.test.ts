import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { isInfurniaDocument, type ParsedWorkOrder, parseInfurnia } from "./infurnia";
import { readPdfText } from "./pdf";

const fixture = (name: string) => new Uint8Array(readFileSync(path.resolve(import.meta.dirname, "../../tests/fixtures/infurnia", name)));

describe("Infurnia work order 138 (Kitchen Sanjay Residence)", () => {
  let parsed: ParsedWorkOrder;

  beforeAll(async () => {
    const pages = await readPdfText(fixture("wo-138.pdf"));
    expect(isInfurniaDocument(pages)).toBe(true);
    parsed = parseInfurnia(pages);
  });

  it("reads the work order details from the footer", () => {
    expect(parsed).toMatchObject({
      woNumber: "138",
      woName: "Kitchen Sanjay Residence",
      clientName: "Sanjay Production",
      producedAt: "2026-01-28T22:24:37+05:30",
    });
  });

  it("reads every material row, and nothing from the list of units", () => {
    expect(parsed.warnings).toEqual([]);
    expect(parsed.sections.map((s) => [s.title, s.expectedRows, s.lines.length])).toEqual([
      ["Core Materials", 3, 3],
      ["Finish Materials", 3, 3],
      ["Edge Bands", 4, 4],
    ]);
    expect(parsed.lines.map((l) => [l.section, l.lineNo, l.name, l.quantity, l.unit])).toEqual([
      ["Core Materials", 1, "9mm CCP BWP Ply - Century Club Prime", 5, "count"],
      ["Core Materials", 2, "16mm CCP BWP Ply - Century Club Prime", 20, "count"],
      ["Core Materials", 3, "16mm HDHMR", 9, "count"],
      ["Finish Materials", 1, "4018 RM Duskin 1.5mm", 9, "count"],
      ["Finish Materials", 2, "608 SUD American Walnut 1mm", 3, "count"],
      ["Finish Materials", 3, "6953 Harbor Grey 0.8mm", 56, "count"],
      ["Edge Bands", 1, "2 x 22 mm 608 American walnut Edgeband", 19945.6, "mm"],
      ["Edge Bands", 2, "2 x22 mm 6953 Harbor Grey Edgeband", 89844.2, "mm"],
      ["Edge Bands", 3, "0.8 x 22mm 6953 Harbor Grey Edgeband", 231596.6, "mm"],
      ["Edge Bands", 4, "1 x 22 mm 4018 Duskin Edgeband", 135325, "mm"],
    ]);
  });

  it("keeps the other columns for the reviewer", () => {
    expect(parsed.lines[5]).toMatchObject({ brand: "GreenLam", dimension: "1220x2440", modelNo: "6953 Harbor Grey 0.8mm", erpCode: null });
    expect(parsed.lines[6]).toMatchObject({ erpCode: "Rehau 068 R", brand: null, rawQuantity: "19945.6000 millimetre" });
    expect(parsed.lines[7]).toMatchObject({ erpCode: "E31051", modelNo: "2 x 22mm 6953 Harbor Grey Edgeband" });
  });
});

describe("Infurnia work order 197 (hardware)", () => {
  let parsed: ParsedWorkOrder;

  beforeAll(async () => {
    parsed = parseInfurnia(await readPdfText(fixture("wo-197-hardware.pdf")));
  });

  it("reads the header even when the client is blank", () => {
    expect(parsed).toMatchObject({
      woNumber: "197",
      woName: "yuvaraj sir - yuvaraj sir kitchen -",
      clientName: null,
      producedAt: "2026-04-01T18:22:49+05:30",
    });
  });

  it("reads all 18 hardware rows with their units, and skips the list of units", () => {
    expect(parsed.warnings).toEqual([]);
    expect(parsed.sections.map((s) => [s.title, s.expectedRows, s.lines.length])).toEqual([["Hardwares", 18, 18]]);
    const byLine = Object.fromEntries(parsed.lines.map((l) => [l.lineNo, [l.name, l.quantity, l.unit]]));
    expect(byLine[5]).toEqual(["8x40 Wooden Dowel", 227, "count"]);
    expect(byLine[13]).toEqual(["Black_C Gola", 2.297, "ft"]);
    expect(byLine[14]).toEqual(["Black_J Gola", 16.929, "ft"]);
    expect(byLine[17]).toEqual(["MH_Hinge with 0 crank,Opening angle 105´°: 9281433- Full overlay", 22, "count"]);
    expect(byLine[18]).toEqual(["100mm Black", 7.422, "m"]);
  });

  it("keeps a tall cell on its own row", () => {
    const [hinge16, hinge17] = [parsed.lines[15], parsed.lines[16]];
    expect(hinge16.modelNo).toBe("0 Crank Hinge");
    expect(hinge17.modelNo).toBe("MH_Hinge with 0 crank,Opening angle 105´°: 9281433- Full overlay");
    expect(hinge17.brand).toBe("Hettich");
  });
});

describe("documents that aren't Infurnia exports", () => {
  it("are recognised as such", () => {
    expect(isInfurniaDocument([[{ str: "Purchase Order", x: 10, y: 800, width: 80, fontSize: 14 }]])).toBe(false);
  });
});
