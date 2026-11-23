import { execFileSync } from "node:child_process";
import path from "node:path";
import pg from "pg";

export const DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/club_test";

/** Rebuild the test database from supabase/migrations + seed.sql. */
export function resetDatabase() {
  const url = new URL(DB_URL);
  execFileSync(path.join(__dirname, "reset.sh"), [url.pathname.slice(1)], {
    env: { ...process.env, PGHOST: url.hostname, PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGPORT: url.port || "5432" },
    stdio: "pipe",
  });
}

export function newPool() {
  return new pg.Pool({ connectionString: DB_URL, max: 10 });
}

export async function one<T = Record<string, unknown>>(pool: pg.Pool | pg.PoolClient, sql: string, params: unknown[] = []): Promise<T> {
  const r = await pool.query(sql, params);
  return r.rows[0] as T;
}

export async function createStaff(pool: pg.Pool, role: "owner" | "manager" | "staff" = "staff", active = true) {
  const u = await one<{ id: string }>(pool, "insert into auth.users (email, raw_user_meta_data) values ($1, '{\"full_name\":\"Test User\"}') returning id", [`${role}-${Math.random().toString(36).slice(2)}@test.local`]);
  await pool.query("update public.profiles set role = $2, is_active = $3 where id = $1", [u.id, role, active]);
  return u.id;
}

export async function equipmentId(pool: pg.Pool, name: string) {
  return (await one<{ id: string }>(pool, "select id from gaming_equipment where name = $1", [name])).id;
}

export async function createCustomer(pool: pg.Pool, name = "Ravi", mobile: string | null = null) {
  return (await one<{ id: string }>(pool, "insert into customers (full_name, mobile) values ($1, $2) returning id", [name, mobile ?? `9${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`])).id;
}

export async function expectDbError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    const msg = (e as Error).message;
    if (!msg.startsWith(code) && !msg.includes(code)) throw new Error(`Expected ${code}, got: ${msg}`);
    return msg;
  }
  throw new Error(`Expected error ${code} but the call succeeded`);
}
