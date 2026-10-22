import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normalizeItemName } from "@/lib/matching/normalize";
import { as, connect, createTestDatabase, signUp } from "./harness";

let db: Client;
let owner: string;
let staff: string;

const row = (overrides: Record<string, unknown> = {}) => ({
  name: "8x40 Wooden Dowel",
  category: "Hardware",
  unit: "piece",
  min_level: 500,
  opening_qty: 1553,
  ...overrides,
});

const importRows = (userId: string, rows: unknown[]) =>
  as(db, userId, () => db.query("select import_products($1::jsonb) as n", [JSON.stringify(rows)]));

const productCount = async () => Number((await db.query("select count(*) from products")).rows[0].count);

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Ravi");
  staff = await signUp(db, "staff@example.com", "Nisha");
  await as(db, owner, () => db.query("select set_member_access($1, 'staff', true)", [staff]));
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("product import", () => {
  it("is owner only", async () => {
    await expect(importRows(staff, [row()])).rejects.toThrow(/owner_only/);
  });

  it("rejects the whole file if any row is invalid, and imports nothing", async () => {
    await expect(importRows(owner, [row(), row({ name: "Minifix", unit: "boxes" })])).rejects.toThrow(/import_invalid_rows/);
    await expect(importRows(owner, [row(), row({ name: "Minifix", opening_qty: -1 })])).rejects.toThrow(/import_invalid_rows/);
    expect(await productCount()).toBe(0);
  });

  it("rejects names that appear twice in the file, even with different spacing", async () => {
    await expect(
      importRows(owner, [row({ name: "2 x 22 mm 6952 Off White Edgeband" }), row({ name: "2 x22mm 6952 off white Edgeband" })]),
    ).rejects.toThrow(/import_duplicate_names/);
  });

  it("creates products, new categories and opening stock in one go", async () => {
    const { rows } = await importRows(owner, [
      row(),
      row({ name: "2 x 22 mm 6952 Off White Edgeband", category: "Edge bands", unit: "mm", min_level: 80000, opening_qty: 400000 }),
      row({ name: "Knob", category: "Handles", opening_qty: 0, min_level: 10 }),
    ]);
    expect(rows[0].n).toBe(3);

    const { rows: products } = await db.query(
      "select name, category_name, unit, min_level::float, on_hand::float from product_overview order by name",
    );
    expect(products).toEqual([
      { name: "2 x 22 mm 6952 Off White Edgeband", category_name: "Edge bands", unit: "mm", min_level: 80000, on_hand: 400000 },
      { name: "8x40 Wooden Dowel", category_name: "Hardware", unit: "piece", min_level: 500, on_hand: 1553 },
      { name: "Knob", category_name: "Handles", unit: "piece", min_level: 10, on_hand: 0 },
    ]);

    const { rows: moves } = await db.query("select kind, quantity::float, reason from stock_movements order by id");
    expect(moves).toEqual([
      { kind: "opening", quantity: 1553, reason: "Opening stock (import)" },
      { kind: "opening", quantity: 400000, reason: "Opening stock (import)" },
    ]);
  });

  it("refuses to import a product that already exists", async () => {
    await expect(importRows(owner, [row({ name: "MINIFIX" }), row({ name: "8x40 wooden  dowel" })])).rejects.toThrow(
      /import_products_exist/,
    );
    expect(await productCount()).toBe(3);
  });
});

describe("name normalization in the app matches the database", () => {
  it.each([
    "2 x22 mm 6953 Harbor Grey Edgeband",
    "0.8 x 22mm 6953 Harbor Grey ",
    "16mm CCP BWP\nPly - Century Club\nPrime",
    "9mm CCP BWP Ply- Century Club Prime",
    "HETTICH SKIRTING LEG_100mm",
    "MH_Hinge with 0 crank,Opening angle 105",
    "Black Screw 3.5x19mm",
    "BZH(160)",
    "1220×2440",
    "  ",
  ])("%j", async (input) => {
    const { rows } = await db.query("select normalize_item_name($1) as key", [input]);
    expect(normalizeItemName(input)).toBe(rows[0].key);
  });
});
