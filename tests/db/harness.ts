import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client, type ClientConfig } from "pg";

// Runs the real migrations against a throwaway database on the local Postgres.
// Override the server with PGHOST / PGPORT / PGUSER if yours differs.
const TEST_DB = "modulr_stock_test";
const ROOT = path.resolve(__dirname, "../..");

const baseConfig: ClientConfig = {
  host: process.env.PGHOST ?? "/tmp",
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER,
};

export async function createTestDatabase(): Promise<void> {
  const admin = new Client({ ...baseConfig, database: "postgres" });
  await admin.connect();
  await admin.query(`drop database if exists ${TEST_DB} with (force)`);
  await admin.query(`create database ${TEST_DB}`);
  await admin.end();

  const db = await connect();
  await db.query(readFileSync(path.join(ROOT, "supabase/tests/supabase_stub.sql"), "utf8"));
  const migrationsDir = path.join(ROOT, "supabase/migrations");
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.query(readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  await db.end();
}

export async function connect(): Promise<Client> {
  const client = new Client({ ...baseConfig, database: TEST_DB });
  await client.connect();
  return client;
}

/** Inserts a login, as Supabase Auth would on sign-up. Returns the user id. */
export async function signUp(db: Client, email: string, fullName: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, { full_name: fullName }],
  );
  return rows[0].id;
}

/**
 * Runs `fn` inside a transaction as a signed-in user (role `authenticated`
 * with the user's id as the JWT subject), or as a signed-out visitor when
 * `userId` is null. Commits on success, rolls back on error.
 */
export async function as<T>(db: Client, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query(`set local role ${userId ? "authenticated" : "anon"}`);
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    const result = await fn();
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}
