import { readFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseGenericTable } from "@/lib/parsing/generic";
import { parseInfurnia } from "@/lib/parsing/infurnia";
import { readPdfText } from "@/lib/parsing/pdf";
import { buildPreview } from "@/lib/products/import-file";
import { as, connect, createTestDatabase, signUp } from "./harness";

// End to end on real data: the product list carried over from the old app,
// then work order 138 read and matched against it.
const root = path.resolve(import.meta.dirname, "../..");
let db: Client;
let owner: string;

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Kiran");
  const csv = readFileSync(path.join(root, "data/old-app-products.csv"), "utf8");
  const { ready } = buildPreview(Papa.parse<string[]>(csv, { skipEmptyLines: "greedy" }).data, new Set());
  await as(db, owner, () => db.query("select import_products($1::jsonb)", [JSON.stringify(ready)]));
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("work order 138 against the current product list", () => {
  it("links the products that exist and leaves the rest for a person", async () => {
    const pages = await readPdfText(new Uint8Array(readFileSync(path.join(root, "tests/fixtures/infurnia/wo-138.pdf"))));
    const { lines } = parseInfurnia(pages);
    const { rows } = await as(db, owner, () =>
      db.query("select idx, method, p.name from match_lines($1::text[]) m left join products p on p.id = m.product_id order by idx", [
        lines.map((l) => l.name),
      ]),
    );

    expect(rows.map((r) => [lines[r.idx - 1].name, r.method, r.name])).toEqual([
      ["9mm CCP BWP Ply - Century Club Prime", "exact", "9mm CCP BWP Ply - Century Club Prime"],
      ["16mm CCP BWP Ply - Century Club Prime", "exact", "16mm CCP BWP Ply - Century Club Prime"],
      // Not in the product list yet: the reviewer creates them once, then they match.
      ["16mm HDHMR", null, null],
      ["4018 RM Duskin 1.5mm", null, null],
      ["608 SUD American Walnut 1mm", null, null],
      ["6953 Harbor Grey 0.8mm", null, null],
      ["2 x 22 mm 608 American walnut Edgeband", null, null],
      ["2 x22 mm 6953 Harbor Grey Edgeband", null, null],
      ["0.8 x 22mm 6953 Harbor Grey Edgeband", null, null],
      ["1 x 22 mm 4018 Duskin Edgeband", null, null],
    ]);
  });
});

describe("a non-Infurnia requisition against the current product list", () => {
  it("suggests the right product for differently worded lines", async () => {
    const pages = await readPdfText(new Uint8Array(readFileSync(path.join(root, "tests/fixtures/other/sample-material-requisition.pdf"))));
    const { lines } = parseGenericTable(pages)!;
    const { rows } = await as(db, owner, () =>
      db.query("select idx, method, candidates from match_lines($1::text[]) order by idx", [lines.map((l) => l.name)]),
    );
    const top = Object.fromEntries(rows.map((r) => [lines[r.idx - 1].name, r.candidates[0]?.name ?? null]));
    expect(rows.every((r) => r.method === null)).toBe(true);
    expect(top["Century Club Prime BWP Ply 16mm"]).toBe("16mm CCP BWP Ply - Century Club Prime");
    expect(top["Wooden dowel 8 x 40"]).toBe("8x40 Wooden Dowel");
    expect(top["Black screw 3.5 x 19"]).toBe("Black Screw 3.5x19mm");
  });
});
