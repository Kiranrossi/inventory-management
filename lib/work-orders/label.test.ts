import { describe, expect, it } from "vitest";
import { closeSuggestions, workOrderLabel } from "./label";

describe("workOrderLabel", () => {
  it("prefixes Infurnia's plain numbers and keeps other numbers as printed", () => {
    expect(workOrderLabel("138", "Kitchen Sanjay Residence")).toBe("WO 138 · Kitchen Sanjay Residence");
    expect(workOrderLabel("MR-2026-0412", "Wardrobe")).toBe("MR-2026-0412 · Wardrobe");
    expect(workOrderLabel(null, "Shop repair")).toBe("Shop repair");
  });
});

describe("closeSuggestions", () => {
  it("keeps only suggestions close to the best one", () => {
    const list = [{ score: 0.91 }, { score: 0.85 }, { score: 0.78 }];
    expect(closeSuggestions(list)).toEqual([{ score: 0.91 }, { score: 0.85 }]);
    expect(closeSuggestions([])).toEqual([]);
  });
});
