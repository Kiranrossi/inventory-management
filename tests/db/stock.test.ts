import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, connect, createTestDatabase, signUp } from "./harness";

let db: Client;
let owner: string;
let staff: string;
let ply16: number; // 16mm CCP BWP Ply, stocked in sheets
let edge: number; // 2 x 22 mm 6953 Harbor Grey Edgeband, stocked in mm

const onHand = async (productId: number) =>
  Number((await db.query("select on_hand from product_stock where product_id = $1", [productId])).rows[0].on_hand);

const ledgerTotal = async (productId: number) =>
  Number(
    (await db.query("select coalesce(sum(quantity), 0) as total from stock_movements where product_id = $1", [productId]))
      .rows[0].total,
  );

async function draftWorkOrder(
  userId: string,
  woNumber: string,
  lines: { raw: string; productId: number | null; qty: number | null }[],
): Promise<number> {
  return as(db, userId, async () => {
    const { rows } = await db.query<{ id: number }>(
      "insert into work_orders (wo_number, name, client_name) values ($1, $2, 'Sanjay Production') returning id",
      [woNumber, `WO ${woNumber}`],
    );
    let lineNo = 1;
    for (const line of lines) {
      await db.query(
        `insert into work_order_lines (work_order_id, line_no, section, raw_text, product_id, quantity, match_method)
         values ($1, $2, 'Core Materials', $3, $4, $5, $6)`,
        [rows[0].id, lineNo++, line.raw, line.productId, line.qty, line.productId ? "manual" : null],
      );
    }
    return Number(rows[0].id);
  });
}

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Ravi");
  staff = await signUp(db, "staff@example.com", "Nisha");
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("team and access", () => {
  it("makes the first sign-up the active owner and parks later sign-ups for approval", async () => {
    const { rows } = await db.query("select email, role, is_active from profiles order by email");
    expect(rows).toEqual([
      { email: "owner@example.com", role: "owner", is_active: true },
      { email: "staff@example.com", role: "staff", is_active: false },
    ]);
  });

  it("shows nothing to a signed-out visitor", async () => {
    await expect(as(db, null, () => db.query("select * from products"))).rejects.toThrow(/permission denied/);
  });

  it("shows no data to a user the owner has not approved yet", async () => {
    const { rows } = await as(db, staff, () => db.query("select * from categories"));
    expect(rows).toHaveLength(0);
  });

  it("only lets the owner approve people", async () => {
    await expect(
      as(db, staff, () => db.query("select set_member_access($1, 'staff', true)", [staff])),
    ).rejects.toThrow(/owner_only/);

    await as(db, owner, () => db.query("select set_member_access($1, 'staff', true)", [staff]));
    const { rows } = await db.query("select is_active from profiles where id = $1", [staff]);
    expect(rows[0].is_active).toBe(true);
  });

  it("refuses to remove the last owner", async () => {
    await expect(
      as(db, owner, () => db.query("select set_member_access($1, 'staff', true)", [owner])),
    ).rejects.toThrow(/last_owner/);
  });

  it("does not let staff change their own role directly", async () => {
    const result = await as(db, staff, () => db.query("update profiles set role = 'owner' where id = $1", [staff]));
    expect(result.rowCount).toBe(0);
  });
});

describe("products", () => {
  it("starts with the four standard categories", async () => {
    const { rows } = await as(db, owner, () => db.query("select name from categories order by sort_order"));
    expect(rows.map((r) => r.name)).toEqual(["Core materials", "Finish materials", "Edge bands", "Hardware"]);
  });

  it("lets the owner set up categories and products", async () => {
    await as(db, owner, async () => {
      await db.query("insert into categories (name) values ('Paint')");
      const core = await db.query(
        `insert into products (name, category_id, unit, min_level)
         select '16mm CCP BWP Ply - Century Club Prime', id, 'sheet', 10 from categories where name = 'Core materials'
         returning id`,
      );
      ply16 = Number(core.rows[0].id);
      const band = await db.query(
        `insert into products (name, category_id, unit, min_level)
         select '2 x 22 mm 6953 Harbor Grey Edgeband', id, 'mm', 50000 from categories where name = 'Edge bands'
         returning id`,
      );
      edge = Number(band.rows[0].id);
    });
    expect(await onHand(ply16)).toBe(0);
  });

  it("treats differently spaced names as the same product", async () => {
    await expect(
      as(db, owner, () =>
        db.query(
          "insert into products (name, category_id, unit) select '2 x22mm 6953 Harbor  Grey Edgeband', id, 'mm' from categories limit 1",
        ),
      ),
    ).rejects.toThrow(/products_match_key_unique/);
  });

  it("lets staff add a product but not edit one", async () => {
    await as(db, staff, () =>
      db.query("insert into products (name, category_id, unit) select '16mm HDHMR', id, 'sheet' from categories where name = 'Core materials'"),
    );
    const edit = await as(db, staff, () => db.query("update products set min_level = 0 where id = $1", [ply16]));
    expect(edit.rowCount).toBe(0);
  });

  it("does not let anyone write stock figures or the ledger directly", async () => {
    const update = await as(db, owner, () => db.query("update product_stock set on_hand = 999 where product_id = $1", [ply16]));
    expect(update.rowCount).toBe(0);
    await expect(
      as(db, owner, () =>
        db.query("insert into stock_movements (product_id, kind, quantity, balance_after, created_by) values ($1, 'opening', 5, 5, $2)", [
          ply16,
          owner,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("stock levels", () => {
  it("records the first figure as opening stock, and requires a reason after that", async () => {
    await as(db, owner, () => db.query("select set_stock_level($1, 25)", [ply16]));
    await as(db, owner, () => db.query("select set_stock_level($1, 100000)", [edge]));
    expect(await onHand(ply16)).toBe(25);

    await expect(as(db, owner, () => db.query("select set_stock_level($1, 24)", [ply16]))).rejects.toThrow(/reason_required/);
    await as(db, owner, () => db.query("select set_stock_level($1, 24, 'Physical count')", [ply16]));
    expect(await onHand(ply16)).toBe(24);

    const kinds = await db.query("select kind from stock_movements where product_id = $1 order by id", [ply16]);
    expect(kinds.rows.map((r) => r.kind)).toEqual(["opening", "adjustment"]);
  });

  it("only lets the owner override stock figures", async () => {
    await expect(as(db, staff, () => db.query("select set_stock_level($1, 1, 'x')", [ply16]))).rejects.toThrow(/owner_only/);
  });

  it("adds received goods to stock", async () => {
    await as(db, staff, () =>
      db.query("select receive_stock($1::jsonb, null, 'INV-77')", [JSON.stringify([{ product_id: ply16, quantity: 6, unit_cost: 2450 }])]),
    );
    expect(await onHand(ply16)).toBe(30);
  });

  it("rejects an empty or invalid receipt without changing anything", async () => {
    await expect(as(db, staff, () => db.query("select receive_stock('[]'::jsonb)"))).rejects.toThrow(/receipt_empty/);
    await expect(
      as(db, staff, () =>
        db.query("select receive_stock($1::jsonb)", [
          JSON.stringify([
            { product_id: ply16, quantity: 5 },
            { product_id: edge, quantity: -1 },
          ]),
        ]),
      ),
    ).rejects.toThrow(/receipt_invalid_line/);
    expect(await onHand(ply16)).toBe(30);
  });
});

describe("work orders", () => {
  it("refuses to confirm while a line has no product", async () => {
    const id = await draftWorkOrder(staff, "900", [{ raw: "Unknown item", productId: null, qty: null }]);
    await expect(as(db, staff, () => db.query("select confirm_work_order($1)", [id]))).rejects.toThrow(
      /work_order_has_unmatched_lines/,
    );
  });

  it("deducts every line, remembers the document wording, and blocks a second deduction of the same order", async () => {
    const id = await draftWorkOrder(staff, "138", [
      { raw: "16mm CCP BWP Ply - Century Club Prime", productId: ply16, qty: 20 },
      { raw: "2 x22 mm 6953 Harbor Grey Edgeband", productId: edge, qty: 89844.2 },
    ]);
    await as(db, staff, () => db.query("select confirm_work_order($1)", [id]));

    expect(await onHand(ply16)).toBe(10);
    expect(await onHand(edge)).toBeCloseTo(10155.8, 3);

    // The edgeband wording matches the product's own name after normalizing,
    // so no alias is needed; nothing else should have been learned either.
    const aliases = await db.query("select count(*)::int as n from product_aliases");
    expect(aliases.rows[0].n).toBe(0);

    const again = await draftWorkOrder(staff, "138", [{ raw: "16mm CCP BWP Ply", productId: ply16, qty: 1 }]);
    await expect(as(db, staff, () => db.query("select confirm_work_order($1)", [again]))).rejects.toThrow(
      /work_order_number_already_confirmed/,
    );
  });

  it("learns a new wording once a person confirms what it means", async () => {
    const id = await draftWorkOrder(staff, "139", [{ raw: "16mm CCP Ply (Club Prime)", productId: ply16, qty: 1 }]);
    await as(db, staff, () => db.query("select confirm_work_order($1)", [id]));
    const { rows } = await db.query("select product_id, alias_key from product_aliases");
    expect(rows).toEqual([{ product_id: String(ply16), alias_key: "16 mm ccp ply (club prime)" }]);
  });

  it("blocks a shortage for staff and lets only the owner confirm it anyway", async () => {
    const id = await draftWorkOrder(staff, "140", [{ raw: "16mm CCP BWP Ply - Century Club Prime", productId: ply16, qty: 15 }]);

    await expect(as(db, staff, () => db.query("select confirm_work_order($1)", [id]))).rejects.toThrow(/insufficient_stock/);
    await expect(as(db, staff, () => db.query("select confirm_work_order($1, true)", [id]))).rejects.toThrow(
      /shortage_needs_owner/,
    );
    expect(await onHand(ply16)).toBe(9);

    const { rows } = await as(db, owner, () => db.query("select confirm_work_order($1, true) as result", [id]));
    expect(rows[0].result.shortage_override).toBe(true);
    expect(rows[0].result.shortages[0]).toMatchObject({ needed: 15, on_hand: 9, short_by: 6 });
    expect(await onHand(ply16)).toBe(-6);

    const status = await db.query("select stock_status from product_overview where id = $1", [ply16]);
    expect(status.rows[0].stock_status).toBe("negative");
  });

  it("does not let a draft edit mark an order as confirmed", async () => {
    const id = await draftWorkOrder(staff, "141", [{ raw: "16mm HDHMR", productId: ply16, qty: 1 }]);
    await expect(
      as(db, staff, () => db.query("update work_orders set status = 'confirmed' where id = $1", [id])),
    ).rejects.toThrow(/permission denied/);
  });

  it("lets only the owner reverse an order, and puts back exactly what was taken", async () => {
    const { rows } = await db.query("select id from work_orders where wo_number = '138' and status = 'confirmed'");
    const id = rows[0].id;
    const plyBefore = await onHand(ply16);
    const edgeBefore = await onHand(edge);

    await expect(as(db, staff, () => db.query("select reverse_work_order($1, 'Wrong file')", [id]))).rejects.toThrow(/owner_only/);
    await expect(as(db, owner, () => db.query("select reverse_work_order($1, '  ')", [id]))).rejects.toThrow(/reason_required/);

    await as(db, owner, () => db.query("select reverse_work_order($1, 'Wrong file uploaded')", [id]));
    expect(await onHand(ply16)).toBe(plyBefore + 20);
    expect(await onHand(edge)).toBeCloseTo(edgeBefore + 89844.2, 3);

    await expect(as(db, owner, () => db.query("select reverse_work_order($1, 'again')", [id]))).rejects.toThrow(
      /work_order_not_confirmed/,
    );
  });

  it("queues two simultaneous confirmations instead of overselling", async () => {
    await as(db, owner, () => db.query("select set_stock_level($1, 10, 'Recount')", [ply16]));
    const first = await draftWorkOrder(staff, "200", [{ raw: "16mm CCP BWP Ply - Century Club Prime", productId: ply16, qty: 7 }]);
    const second = await draftWorkOrder(staff, "201", [{ raw: "16mm CCP BWP Ply - Century Club Prime", productId: ply16, qty: 7 }]);

    const other = await connect();
    try {
      // Connection 1 confirms and holds its transaction open.
      await db.query("begin");
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [staff]);
      await db.query("select confirm_work_order($1)", [first]);

      // Connection 2 must wait for the lock, then see the reduced stock.
      const racing = as(other, staff, () => other.query("select confirm_work_order($1)", [second]));
      await new Promise((resolve) => setTimeout(resolve, 200));
      await db.query("commit");

      await expect(racing).rejects.toThrow(/insufficient_stock/);
    } finally {
      await other.end();
    }
    expect(await onHand(ply16)).toBe(3);
  });
});

describe("ledger", () => {
  it("is append-only, even for the database owner", async () => {
    await expect(db.query("delete from stock_movements")).rejects.toThrow(/append-only/);
    await expect(db.query("update stock_movements set quantity = 1")).rejects.toThrow(/append-only/);
  });

  it("always adds up to the stock on hand", async () => {
    for (const id of [ply16, edge]) {
      expect(await ledgerTotal(id)).toBeCloseTo(await onHand(id), 3);
    }
  });
});

describe("name normalization", () => {
  it.each([
    ["2 x22 mm 6953 Harbor Grey Edgeband", "2 x 22 mm 6953 harbor grey edgeband"],
    ["2 x 22mm 6953 Harbor Grey Edgeband", "2 x 22 mm 6953 harbor grey edgeband"],
    ["0.8 x 22mm 6953 Harbor Grey ", "0.8 x 22 mm 6953 harbor grey"],
    ["16mm CCP BWP\nPly - Century Club\nPrime", "16 mm ccp bwp ply - century club prime"],
    ["9mm CCP BWP Ply- Century Club Prime", "9 mm ccp bwp ply - century club prime"],
    ["HETTICH SKIRTING LEG_100mm", "hettich skirting leg 100 mm"],
    ["1220x2440", "1220 x 2440"],
  ])("normalizes %j", async (input, expected) => {
    const { rows } = await db.query("select normalize_item_name($1) as key", [input]);
    expect(rows[0].key).toBe(expected);
  });
});
