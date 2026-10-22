import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, connect, createTestDatabase, signUp } from "./harness";

let db: Client;
let owner: string;
let outsider: string;
const ids: Record<string, number> = {};

async function confirmedOrder(woNumber: string, lines: [string, number][]) {
  return as(db, owner, async () => {
    const { rows } = await db.query("insert into work_orders (wo_number, name) values ($1, $1) returning id", [woNumber]);
    let n = 1;
    for (const [name, qty] of lines) {
      await db.query(
        "insert into work_order_lines (work_order_id, line_no, section, raw_text, product_id, quantity, match_method) values ($1, $2, 'x', $3, $4, $5, 'manual')",
        [rows[0].id, n++, name, ids[name], qty],
      );
    }
    await db.query("select confirm_work_order($1, true)", [rows[0].id]);
    return Number(rows[0].id);
  });
}

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Kiran");
  outsider = await signUp(db, "new@example.com", "Pending");
  await as(db, owner, () =>
    db.query("select import_products($1::jsonb)", [
      JSON.stringify([
        { name: "16mm Ply", category: "Core materials", unit: "sheet", min_level: 10, opening_qty: 100 },
        { name: "Harbor Grey 0.8mm", category: "Finish materials", unit: "sheet", min_level: 5, opening_qty: 40 },
        { name: "2 x 22 mm Edgeband", category: "Edge bands", unit: "mm", min_level: 50000, opening_qty: 500000 },
        { name: "Knob", category: "Hardware", unit: "piece", min_level: 10, opening_qty: 50 },
      ]),
    ]),
  );
  for (const row of (await db.query("select id, name from products")).rows) ids[row.name] = Number(row.id);

  await confirmedOrder("1", [["16mm Ply", 20], ["2 x 22 mm Edgeband", 90000]]);
  await confirmedOrder("2", [["16mm Ply", 5], ["Harbor Grey 0.8mm", 4]]);
  const reversed = await confirmedOrder("3", [["16mm Ply", 7]]);
  await as(db, owner, () => db.query("select reverse_work_order($1, 'wrong file')", [reversed]));
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("usage by product", () => {
  it("counts confirmed work orders net of reversals, with stock left", async () => {
    const { rows } = await as(db, owner, () =>
      db.query("select name, used::float, work_orders, on_hand::float from report_usage_by_product(now() - interval '30 days') order by name"),
    );
    expect(rows).toEqual([
      { name: "16mm Ply", used: 25, work_orders: 2, on_hand: 75 },
      { name: "2 x 22 mm Edgeband", used: 90000, work_orders: 1, on_hand: 410000 },
      { name: "Harbor Grey 0.8mm", used: 4, work_orders: 1, on_hand: 36 },
      { name: "Knob", used: 0, work_orders: 0, on_hand: 50 },
    ]);
  });

  it("ignores usage before the start date", async () => {
    const { rows } = await as(db, owner, () =>
      db.query("select sum(used)::float as total from report_usage_by_product(now() + interval '1 minute')"),
    );
    expect(rows[0].total).toBe(0);
  });
});

describe("usage over time", () => {
  it("groups by month and category, in India time", async () => {
    const { rows } = await as(db, owner, () =>
      db.query("select category_name, unit, used::float from report_usage_series(now() - interval '30 days', 'month') order by category_name"),
    );
    expect(rows).toEqual([
      { category_name: "Core materials", unit: "sheet", used: 25 },
      { category_name: "Edge bands", unit: "mm", used: 90000 },
      { category_name: "Finish materials", unit: "sheet", used: 4 },
    ]);
  });

  it("shows nothing to someone who isn't approved", async () => {
    const { rows } = await as(db, outsider, () => db.query("select * from report_usage_series(now() - interval '30 days', 'week')"));
    expect(rows).toEqual([]);
  });
});
