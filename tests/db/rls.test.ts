/** Row Level Security: browsers (anon/authenticated) may only read, and only as active staff. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { createStaff, expectDbError, newPool, resetDatabase } from "./helpers";

let pool: pg.Pool;
let active: string;
let inactive: string;
let owner: string;

beforeAll(async () => {
  resetDatabase();
  pool = newPool();
  active = await createStaff(pool, "staff", true);
  inactive = await createStaff(pool, "staff", false);
  owner = await createStaff(pool, "owner", true);
  await pool.query("grant select, insert, update, delete on all tables in schema public to anon, authenticated");
  await pool.query("grant execute on all functions in schema public to anon, authenticated");
  // Re-apply the migration's revokes (the blanket grant above simulates Supabase's default privileges)
  await pool.query(`do $$ declare f record; begin
    for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('start_session','record_payment','record_split_payment','reverse_payment','cancel_invoice','ledger_adjustment')
    loop execute format('revoke all on function %s from anon, authenticated', f.sig); end loop; end $$`);
});
afterAll(async () => pool?.end());

async function asUser<T>(userId: string | null, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${userId ? "authenticated" : "anon"}`);
    if (userId) await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    return await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

describe("row level security", () => {
  it("anonymous users see nothing", async () => {
    const n = await asUser(null, async (c) => (await c.query("select count(*)::int n from gaming_equipment")).rows[0].n);
    expect(n).toBe(0);
  });
  it("inactive staff see nothing", async () => {
    const n = await asUser(inactive, async (c) => (await c.query("select count(*)::int n from gaming_equipment")).rows[0].n);
    expect(n).toBe(0);
  });
  it("active staff can read operational data", async () => {
    const n = await asUser(active, async (c) => (await c.query("select count(*)::int n from gaming_equipment")).rows[0].n);
    expect(n).toBe(6);
  });
  it("authenticated users cannot write directly (no write policies)", async () => {
    await asUser(active, async (c) => {
      const r = await c.query("update gaming_equipment set hourly_rate = 1");
      expect(r.rowCount).toBe(0);
    });
    await expectDbError(asUser(active, (c) => c.query("insert into customers (full_name) values ('x')")), "row-level security");
  });
  it("staff cannot read the audit log; owner can", async () => {
    await pool.query("insert into audit_logs (action, entity_type) values ('test', 'test')");
    expect(await asUser(active, async (c) => (await c.query("select count(*)::int n from audit_logs")).rows[0].n)).toBe(0);
    expect(await asUser(owner, async (c) => (await c.query("select count(*)::int n from audit_logs")).rows[0].n)).toBeGreaterThan(0);
  });
  it("staff only see their own profile", async () => {
    expect(await asUser(active, async (c) => (await c.query("select count(*)::int n from profiles")).rows[0].n)).toBe(1);
    expect(await asUser(owner, async (c) => (await c.query("select count(*)::int n from profiles")).rows[0].n)).toBe(3);
  });
  it("business functions cannot be executed from the browser roles", async () => {
    await expectDbError(asUser(active, (c) => c.query("select * from record_payment(gen_random_uuid(),'cash',1,null,'manual',null,null,null,null,null)")), "permission denied");
  });
  it("new sign-ups get an inactive staff profile (cannot self-elevate)", async () => {
    const u = (await pool.query("insert into auth.users (email, raw_user_meta_data) values ('evil@x.com', '{\"role\":\"owner\"}') returning id")).rows[0];
    const p = (await pool.query("select role, is_active from profiles where id = $1", [u.id])).rows[0];
    expect(p).toEqual({ role: "staff", is_active: false });
  });
});
