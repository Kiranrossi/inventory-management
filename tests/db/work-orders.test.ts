import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, connect, createTestDatabase, signUp } from "./harness";

let db: Client;
let owner: string;
let staff: string;
let outsider: string;
const ids: Record<string, number> = {};

const doc = (sha: string) => ({
  file_name: "138Panel_Materials.pdf",
  storage_path: `2026/${sha}.pdf`,
  sha256: sha,
  parser: "infurnia-v1",
  parse_result: { sections: 3 },
});
const header = { wo_number: "138", name: "Kitchen Sanjay Residence", client_name: "Sanjay Production", source_timestamp: "2026-01-28T22:24:37+05:30" };

const createDraft = (userId: string, sha: string, lines: unknown[]) =>
  as(db, userId, () =>
    db.query("select create_work_order_draft($1::jsonb, $2::jsonb, $3::jsonb) as id", [
      JSON.stringify(doc(sha)),
      JSON.stringify(header),
      JSON.stringify(lines),
    ]),
  ).then((r) => Number(r.rows[0].id));

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Ravi");
  staff = await signUp(db, "staff@example.com", "Nisha");
  outsider = await signUp(db, "new@example.com", "Unapproved");
  await as(db, owner, async () => {
    await db.query("select set_member_access($1, 'staff', true)", [staff]);
    await db.query(
      `select import_products($1::jsonb)`,
      [
        JSON.stringify([
          { name: "9mm CCP BWP Ply - Century Club Prime", category: "Core materials", unit: "sheet", min_level: 15, opening_qty: 80 },
          { name: "16mm CCP BWP Ply - Century Club Prime", category: "Core materials", unit: "sheet", min_level: 10, opening_qty: 60 },
          { name: "2 x 22 mm 6953 Harbor Grey Edgeband", category: "Edge bands", unit: "mm", min_level: 50000, opening_qty: 250000 },
          { name: "0.8 x 22 mm 6953 Harbor Grey Edgeband", category: "Edge bands", unit: "mm", min_level: 50000, opening_qty: 300000 },
        ]),
      ],
    );
  });
  for (const row of (await db.query("select id, name from products")).rows) ids[row.name] = Number(row.id);
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("matching document wording to products", () => {
  it("matches exact names despite Infurnia's spacing, and suggests close ones", async () => {
    const { rows } = await as(db, staff, () =>
      db.query("select idx, product_id, method, candidates from match_lines($1::text[]) order by idx", [
        ["2 x22 mm 6953 Harbor Grey Edgeband", "16mm HDHMR", "9mm CCP BWP Ply - Century Club"],
      ]),
    );
    expect(rows[0]).toMatchObject({ product_id: String(ids["2 x 22 mm 6953 Harbor Grey Edgeband"]), method: "exact" });
    expect(rows[1]).toMatchObject({ product_id: null, method: null });
    expect(rows[2]).toMatchObject({ product_id: null, method: null });
    expect(rows[2].candidates[0]).toMatchObject({ id: ids["9mm CCP BWP Ply - Century Club Prime"], unit: "sheet" });
  });

  it("uses a wording a person confirmed before", async () => {
    await db.query("insert into product_aliases (product_id, alias_text, created_by) values ($1, '9mm CCP Ply Club Prime', $2)", [
      ids["9mm CCP BWP Ply - Century Club Prime"],
      owner,
    ]);
    const { rows } = await as(db, staff, () => db.query("select product_id, method from match_lines($1::text[])", [["9MM ccp ply club prime"]]));
    expect(rows[0]).toEqual({ product_id: String(ids["9mm CCP BWP Ply - Century Club Prime"]), method: "alias" });
  });

  it("gives nothing to someone who isn't approved", async () => {
    const { rows } = await as(db, outsider, () =>
      db.query("select product_id, candidates from match_lines($1::text[])", [["16mm CCP BWP Ply - Century Club Prime"]]),
    );
    expect(rows[0]).toEqual({ product_id: null, candidates: [] });
  });
});

describe("work order drafts", () => {
  it("creates the document, draft and lines together", async () => {
    const id = await createDraft(staff, "sha-1", [
      { line_no: 1, section: "Core Materials", raw_text: "16mm CCP BWP Ply - Century Club Prime", raw_quantity: 20, raw_unit: null, product_id: ids["16mm CCP BWP Ply - Century Club Prime"], quantity: 20, match_method: "exact" },
      { line_no: 3, section: "Core Materials", raw_text: "16mm HDHMR", raw_quantity: 9, raw_unit: null, product_id: null, quantity: 9, match_method: null },
    ]);
    const { rows: [wo] } = await db.query("select wo_number, name, client_name, status, created_by from work_orders where id = $1", [id]);
    expect(wo).toEqual({ wo_number: "138", name: "Kitchen Sanjay Residence", client_name: "Sanjay Production", status: "draft", created_by: staff });
    const { rows: lines } = await db.query("select raw_text, product_id, quantity::float from work_order_lines where work_order_id = $1 order by line_no", [id]);
    // An unmatched line keeps no quantity until a product is chosen.
    expect(lines.map((l) => l.quantity)).toEqual([20, null]);
  });

  it("refuses the same file twice and points to the existing work order", async () => {
    const { rows } = await db.query("select id from work_orders limit 1");
    await expect(
      createDraft(staff, "sha-1", [{ line_no: 1, section: "x", raw_text: "x", raw_quantity: 1, raw_unit: null, product_id: null, quantity: null, match_method: null }]),
    ).rejects.toMatchObject({ message: "document_already_uploaded", detail: String(rows[0].id) });
  });

  it("is only for approved team members", async () => {
    await expect(
      createDraft(outsider, "sha-2", [{ line_no: 1, section: "x", raw_text: "x", raw_quantity: 1, raw_unit: null, product_id: null, quantity: null, match_method: null }]),
    ).rejects.toThrow(/not_authorized/);
  });

  it("deletes a draft with its document so the file can be uploaded again", async () => {
    const id = await createDraft(staff, "sha-3", [
      { line_no: 1, section: "Core Materials", raw_text: "9mm", raw_quantity: 5, raw_unit: null, product_id: ids["9mm CCP BWP Ply - Century Club Prime"], quantity: 5, match_method: "manual" },
    ]);
    const { rows } = await as(db, staff, () => db.query("select delete_work_order_draft($1) as path", [id]));
    expect(rows[0].path).toBe("2026/sha-3.pdf");
    expect((await db.query("select count(*)::int as n from documents where sha256 = 'sha-3'")).rows[0].n).toBe(0);
    await createDraft(staff, "sha-3", [{ line_no: 1, section: "x", raw_text: "x", raw_quantity: 1, raw_unit: null, product_id: null, quantity: null, match_method: null }]);
  });

  it("won't delete a confirmed work order", async () => {
    const { rows } = await db.query("select id from work_orders where wo_number = '138' and status = 'draft' order by id limit 1");
    const id = rows[0].id;
    await as(db, staff, () => db.query("delete from work_order_lines where work_order_id = $1 and product_id is null", [id]));
    await as(db, staff, () => db.query("select confirm_work_order($1)", [id]));
    await expect(as(db, staff, () => db.query("select delete_work_order_draft($1)", [id]))).rejects.toThrow(/work_order_not_draft/);
  });
});

describe("work order files", () => {
  it("lets the team store and read files only in the work-orders bucket", async () => {
    await as(db, staff, () => db.query("insert into storage.objects (bucket_id, name) values ('work-orders', '2026/a.pdf')"));
    await expect(
      as(db, outsider, () => db.query("insert into storage.objects (bucket_id, name) values ('work-orders', '2026/b.pdf')")),
    ).rejects.toThrow(/row-level security/);
    const { rows } = await as(db, outsider, () => db.query("select name from storage.objects"));
    expect(rows).toEqual([]);
  });

  it("never lets anyone delete the file behind a work order", async () => {
    await as(db, staff, () => db.query("insert into storage.objects (bucket_id, name) values ('work-orders', '2026/sha-1.pdf')"));
    const kept = await as(db, staff, () => db.query("delete from storage.objects where name = '2026/sha-1.pdf'"));
    expect(kept.rowCount).toBe(0);
    const removed = await as(db, staff, () => db.query("delete from storage.objects where name = '2026/a.pdf'"));
    expect(removed.rowCount).toBe(1);
  });
});

describe("work orders typed in by hand", () => {
  it("can start with no items and no file, and can't be confirmed empty", async () => {
    const { rows } = await as(db, staff, () =>
      db.query("select create_work_order_draft(null, $1::jsonb, '[]'::jsonb) as id", [JSON.stringify({ name: "Shop repair", wo_number: "H-1" })]),
    );
    const id = Number(rows[0].id);
    const { rows: [wo] } = await db.query("select name, document_id, status from work_orders where id = $1", [id]);
    expect(wo).toEqual({ name: "Shop repair", document_id: null, status: "draft" });
    await expect(as(db, staff, () => db.query("select confirm_work_order($1)", [id]))).rejects.toThrow(/work_order_empty/);

    await as(db, staff, () =>
      db.query(
        "insert into work_order_lines (work_order_id, line_no, section, raw_text, raw_quantity, raw_unit, product_id, quantity, match_method) values ($1, 1, 'Added by hand', '9mm ply', 2, 'sheet', $2, 2, 'manual')",
        [id, ids["9mm CCP BWP Ply - Century Club Prime"]],
      ),
    );
    await as(db, staff, () => db.query("select confirm_work_order($1)", [id]));
    expect((await db.query("select status from work_orders where id = $1", [id])).rows[0].status).toBe("confirmed");
  });

  it("needs a name", async () => {
    await expect(
      as(db, staff, () => db.query("select create_work_order_draft(null, '{}'::jsonb, '[]'::jsonb)")),
    ).rejects.toThrow(/work_order_name_required/);
  });
});
