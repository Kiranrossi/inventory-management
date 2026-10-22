import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, connect, createTestDatabase, signUp } from "./harness";

let db: Client;
let owner: string;
let staff: string;

beforeAll(async () => {
  await createTestDatabase();
  db = await connect();
  owner = await signUp(db, "owner@example.com", "Kiran");
  staff = await signUp(db, "staff@example.com", "Nisha");
  await as(db, owner, () => db.query("select set_member_access($1, 'staff', true)", [staff]));
  // Written by the server with the secret key (here: the database owner).
  await db.query("insert into notification_log (kind, recipients, product_ids) values ('low_stock_digest', '{owner@example.com}', '{1,2}')");
}, 60_000);

afterAll(async () => {
  await db?.end();
});

describe("low-stock email log", () => {
  it("is visible to the owner only", async () => {
    expect((await as(db, owner, () => db.query("select * from notification_log"))).rows).toHaveLength(1);
    expect((await as(db, staff, () => db.query("select * from notification_log"))).rows).toHaveLength(0);
  });

  it("can't be written from the app, even by the owner", async () => {
    await expect(
      as(db, owner, () => db.query("insert into notification_log (kind, recipients) values ('test', '{x@example.com}')")),
    ).rejects.toThrow(/permission denied/);
    await expect(as(db, owner, () => db.query("delete from notification_log"))).rejects.toThrow(/permission denied/);
  });
});
