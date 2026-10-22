import { describe, expect, it } from "vitest";
import { toStockQuantity } from "./units";

describe("toStockQuantity", () => {
  it("passes counts through for sheets and pieces", () => {
    expect(toStockQuantity(20, "count", "sheet")).toBe(20);
    expect(toStockQuantity(227, "count", "piece")).toBe(227);
  });

  it("keeps edge band lengths in mm and converts metres", () => {
    expect(toStockQuantity(19945.6, "mm", "mm")).toBe(19945.6);
    expect(toStockQuantity(2.5, "m", "mm")).toBe(2500);
    expect(toStockQuantity(2.297, "ft", "mm")).toBe(700.126);
  });

  it("refuses combinations that can't be right", () => {
    expect(toStockQuantity(89844.2, "mm", "sheet")).toBeNull();
    expect(toStockQuantity(9, "count", "mm")).toBeNull();
  });
});

describe("toStockQuantity for other units", () => {
  it("handles weights, volumes and quantities typed in the product's own unit", () => {
    expect(toStockQuantity(5, "kg", "kg")).toBe(5);
    expect(toStockQuantity(2, "litre", "litre")).toBe(2);
    expect(toStockQuantity(3, "sheet", "piece")).toBe(3);
    expect(toStockQuantity(3, "kg", "piece")).toBeNull();
  });
});
