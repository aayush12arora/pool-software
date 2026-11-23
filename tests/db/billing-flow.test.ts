/**
 * End-to-end financial flows against real PostgreSQL using the exact
 * migrations deployed to Supabase, with invoice figures produced by the
 * TypeScript billing engine (same code path as the API).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { buildSessionInvoice, buildOrderInvoice } from "@/lib/billing/invoice";
import type { PricingConfig } from "@/lib/billing/types";
import { createCustomer, createStaff, equipmentId, expectDbError, newPool, one, resetDatabase } from "./helpers";

let pool: pg.Pool;
let staff: string;
let manager: string;
const settings = { tax_enabled: false, tax_name: "GST", tax_rate: 0, total_rounding: "none" as const };

beforeAll(async () => {
  resetDatabase();
  pool = newPool();
  staff = await createStaff(pool, "staff");
  manager = await createStaff(pool, "manager");
});
afterAll(async () => pool?.end());

async function start(eqName: string, customerId: string | null = null, name = "Walk-in") {
  const eq = await equipmentId(pool, eqName);
  return one<{ id: string; started_at: Date; status: string; pricing_snapshot: PricingConfig }>(pool, "select * from start_session($1,$2,$3,null,null,$4)", [eq, customerId, name, staff]);
}

/** End a session as the API does: end_session → TS engine → create_session_invoice. */
async function endAndBill(sessionId: string, opts: { backdateMinutes?: number; discount?: { type: "none" } | { type: "percent"; value: number } } = {}) {
  if (opts.backdateMinutes) await pool.query("update gaming_sessions set started_at = now() - make_interval(mins => $2) where id = $1", [sessionId, opts.backdateMinutes]);
  const s = await one<{ started_at: string; ended_at: string; rounds: number; pricing_snapshot: PricingConfig }>(pool, "select to_json(started_at)#>>'{}' as started_at, to_json(ended_at)#>>'{}' as ended_at, rounds, pricing_snapshot from end_session($1, $2)", [sessionId, staff]);
  const items = (await pool.query("select oi.product_id, oi.product_name, oi.unit_price::float8 as unit_price, oi.quantity from order_items oi join orders o on o.id = oi.order_id where o.session_id = $1", [sessionId])).rows;
  const built = buildSessionInvoice({ pricing: s.pricing_snapshot, startedAt: s.started_at, endedAt: s.ended_at, rounds: s.rounds, orderLines: items, discount: opts.discount ?? { type: "none" }, settings });
  const inv = await one<{ id: string; invoice_number: string; total: string; balance_due: string; status: string; customer_id: string | null }>(pool, "select * from create_session_invoice($1, $2, $3, $4)", [sessionId, JSON.stringify(built.invoice), JSON.stringify(built.items), staff]);
  return { inv, built };
}

const status = async (name: string) => (await one<{ status: string }>(pool, "select status from gaming_equipment where name = $1", [name])).status;

describe("session lifecycle", () => {
  it("starting a session occupies the equipment with a server timestamp and pricing snapshot", async () => {
    const s = await start("Pool Table 1");
    expect(s.status).toBe("active");
    expect(Math.abs(new Date(s.started_at).getTime() - Date.now())).toBeLessThan(60_000);
    expect(s.pricing_snapshot).toMatchObject({ pricing_model: "hourly", hourly_rate: 300, equipment_name: "Pool Table 1", category_name: "Pool" });
    expect(await status("Pool Table 1")).toBe("occupied");
  });

  it("prevents a second session on occupied equipment", async () => {
    await expectDbError(start("Pool Table 1"), "EQUIPMENT_NOT_AVAILABLE");
  });

  it("prevents concurrent double-starts (race) — exactly one wins", async () => {
    const eq = await equipmentId(pool, "Snooker Table 1");
    const attempts = await Promise.allSettled(
      Array.from({ length: 8 }, () => pool.query("select * from start_session($1, null, 'Racer', null, null, $2)", [eq, staff])),
    );
    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    const active = await one<{ n: string }>(pool, "select count(*) n from gaming_sessions where equipment_id = $1 and status = 'active'", [eq]);
    expect(Number(active.n)).toBe(1);
  });

  it("the unique index is a last line of defence even if status were wrong", async () => {
    const eq = await equipmentId(pool, "Snooker Table 1");
    await pool.query("update gaming_equipment set status = 'available' where id = $1", [eq]); // simulate a corrupted status
    await expectDbError(pool.query("select * from start_session($1, null, 'X', null, null, $2)", [eq, staff]), "EQUIPMENT_NOT_AVAILABLE");
    await pool.query("update gaming_equipment set status = 'occupied' where id = $1", [eq]);
  });

  it("end_session is idempotent and records the server end time", async () => {
    const s = await start("Table Tennis Table 1");
    const a = await one<{ ended_at: Date; status: string }>(pool, "select * from end_session($1,$2)", [s.id, staff]);
    const b = await one<{ ended_at: Date; status: string }>(pool, "select * from end_session($1,$2)", [s.id, staff]);
    expect(a.status).toBe("ended");
    expect(b.ended_at.getTime()).toBe(a.ended_at.getTime());
  });
});

describe("billing, payments and ledger", () => {
  it("bills a 90-minute pool game at ₹300/h = ₹450 plus F&B, and moves equipment to payment pending", async () => {
    const custId = await createCustomer(pool, "Asha");
    const s = await start("Pool Table 2", custId);
    const drink = await one<{ id: string; stock: number }>(pool, "select id, stock from products where sku = 'DRK-001'");
    await pool.query("select add_order_item($1, null, $2, 2, $3)", [s.id, drink.id, staff]);
    const after = await one<{ stock: number }>(pool, "select stock from products where id = $1", [drink.id]);
    expect(after.stock).toBe(drink.stock - 2);

    const { inv } = await endAndBill(s.id, { backdateMinutes: 90 });
    expect(Number(inv.total)).toBeGreaterThanOrEqual(530); // 450 + 80 (+ seconds elapsed during the test)
    expect(Number(inv.total)).toBeLessThan(540);
    expect(inv.status).toBe("pending");
    expect(inv.invoice_number).toMatch(/^INV-\d{6}$/);
    expect(await status("Pool Table 2")).toBe("payment_pending");
    const sess = await one<{ status: string }>(pool, "select status from gaming_sessions where id = $1", [s.id]);
    expect(sess.status).toBe("billed");

    // Cannot invoice the same session twice
    await expectDbError(pool.query("select * from create_session_invoice($1, '{}'::jsonb, '[]'::jsonb, $2)", [s.id, staff]), "ALREADY_INVOICED");
  });

  it("split + partial payments, credit to ledger, repayment, settlement frees equipment", async () => {
    const custId = await createCustomer(pool, "Vikram");
    const s = await start("Air Hockey Machine 1", custId);
    const { inv } = await endAndBill(s.id, { backdateMinutes: 40 }); // 3 × 15-min slots × ₹100
    expect(Number(inv.total)).toBe(300);

    // Partial cash payment
    await pool.query("select * from record_payment($1,'cash',100,null,'manual',null,null,'k-partial-1',null,$2)", [inv.id, staff]);
    let i = await one<{ status: string; balance_due: string; amount_paid: string }>(pool, "select * from invoices where id = $1", [inv.id]);
    expect(i.status).toBe("partially_paid");
    expect(Number(i.balance_due)).toBe(200);
    expect(await status("Air Hockey Machine 1")).toBe("payment_pending");

    // Split: ₹120 UPI + ₹80 credit settles it atomically
    const rows = (await pool.query("select * from record_split_payment($1, $2, 'split-1', null, $3)", [inv.id, JSON.stringify([{ method: "upi", amount: 120, reference: "UTR1" }, { method: "credit", amount: 80 }]), staff])).rows;
    expect(rows).toHaveLength(2);
    i = await one(pool, "select * from invoices where id = $1", [inv.id]);
    expect(i).toMatchObject({ status: "credit", balance_due: "0.00", amount_paid: "220.00" });
    expect(await status("Air Hockey Machine 1")).toBe("available");

    // Replaying the same split submission is a no-op (idempotency)
    const replay = (await pool.query("select * from record_split_payment($1, $2, 'split-1', null, $3)", [inv.id, JSON.stringify([{ method: "upi", amount: 120 }, { method: "credit", amount: 80 }]), staff])).rows;
    expect(replay.map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort());

    // Ledger: credit sale created a debit
    let bal = await one<{ balance: string }>(pool, "select balance from customer_balances where customer_id = $1", [custId]);
    expect(Number(bal.balance)).toBe(80);

    // Repayment cannot exceed dues; partial then full repayment
    await expectDbError(pool.query("select * from record_repayment($1, 100, 'cash', null, 'rp-x', null, $2)", [custId, staff]), "AMOUNT_EXCEEDS_BALANCE");
    await pool.query("select * from record_repayment($1, 30, 'cash', null, 'rp-1', null, $2)", [custId, staff]);
    await pool.query("select * from record_repayment($1, 50, 'upi', 'UTR2', 'rp-2', null, $2)", [custId, staff]);
    bal = await one(pool, "select balance from customer_balances where customer_id = $1", [custId]);
    expect(Number(bal.balance)).toBe(0);
    const ledger = (await pool.query("select entry_type, debit::float8, credit::float8, balance_after::float8 from customer_ledger where customer_id = $1 order by created_at", [custId])).rows;
    expect(ledger.map((l) => [l.entry_type, l.balance_after])).toEqual([["credit_sale", 80], ["repayment", 50], ["repayment", 0]]);
  });

  it("rejects over-payment, payment on settled invoices, and credit for walk-ins", async () => {
    const s = await start("Foosball Table 1");
    const { inv } = await endAndBill(s.id, { backdateMinutes: 10 });
    expect(Number(inv.total)).toBe(100);
    await expectDbError(pool.query("select * from record_payment($1,'cash',150,null,'manual',null,null,null,null,$2)", [inv.id, staff]), "AMOUNT_EXCEEDS_BALANCE");
    await expectDbError(pool.query("select * from record_payment($1,'credit',50,null,'manual',null,null,null,null,$2)", [inv.id, staff]), "CUSTOMER_REQUIRED");
    await pool.query("select * from record_payment($1,'card',100,null,'manual',null,null,null,null,$2)", [inv.id, staff]);
    await expectDbError(pool.query("select * from record_payment($1,'cash',1,null,'manual',null,null,null,null,$2)", [inv.id, staff]), "INVOICE_SETTLED");
  });

  it("concurrent duplicate submissions of the same payment are processed once", async () => {
    const s = await start("Foosball Table 1");
    const { inv } = await endAndBill(s.id, { backdateMinutes: 10 });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => pool.query("select * from record_payment($1,'cash',100,null,'manual',null,null,'dup-key-1',null,$2)", [inv.id, staff])));
    const ids = new Set(results.filter((r) => r.status === "fulfilled").map((r) => (r as PromiseFulfilledResult<pg.QueryResult>).value.rows[0].id));
    expect(ids.size).toBe(1);
    const count = await one<{ n: string }>(pool, "select count(*) n from payments where invoice_id = $1", [inv.id]);
    expect(Number(count.n)).toBe(1);
  });

  it("gateway webhook payments are de-duplicated by gateway payment id", async () => {
    const s = await start("Foosball Table 1");
    const { inv } = await endAndBill(s.id, { backdateMinutes: 10 });
    const call = () => pool.query("select * from record_payment($1,'upi',100,'UTRG','gateway','razorpay','pay_ABC','razorpay:pay_ABC',null,null)", [inv.id]);
    const a = (await call()).rows[0];
    const b = (await call()).rows[0];
    expect(a.id).toBe(b.id);
    expect((await one<{ status: string }>(pool, "select status from invoices where id = $1", [inv.id])).status).toBe("paid");
  });

  it("payments and ledger entries are immutable at the database level", async () => {
    const p = await one<{ id: string }>(pool, "select id from payments limit 1");
    await expectDbError(pool.query("update payments set amount = 1 where id = $1", [p.id]), "IMMUTABLE_RECORD");
    await expectDbError(pool.query("delete from payments where id = $1", [p.id]), "IMMUTABLE_RECORD");
    const l = await one<{ id: string }>(pool, "select id from customer_ledger limit 1");
    await expectDbError(pool.query("update customer_ledger set debit = 0 where id = $1", [l.id]), "IMMUTABLE_RECORD");
    await expectDbError(pool.query("delete from invoices"), "IMMUTABLE_RECORD");
  });

  it("invoice arithmetic is enforced by check constraints", async () => {
    const inv = await one<{ id: string }>(pool, "select id from invoices limit 1");
    await expectDbError(pool.query("update invoices set total = total + 1, balance_due = balance_due + 1 where id = $1", [inv.id]), "invoices_total_math");
    await expectDbError(pool.query("update invoices set balance_due = balance_due + 1 where id = $1", [inv.id]), "invoices_balance_math");
  });

});

async function freshEquipment(name: string, model = "hourly", hourly = 300, perSession = 0, rc: Record<string, unknown> = {}) {
  const cat = await one<{ id: string }>(pool, "select id from game_categories where slug = 'pool'");
  await pool.query(
    "insert into gaming_equipment (name, category_id, pricing_model, hourly_rate, per_session_rate, minimum_duration, billing_increment, rate_configuration) values ($1,$2,$3,$4,$5,0,1,$6)",
    [name, cat.id, model, hourly, perSession, JSON.stringify(rc)],
  );
  return name;
}

describe("reversals, cancellations and integrity", () => {
  it("reverses a credit payment: invoice balance reopens and ledger is credited back", async () => {
    const eq = await freshEquipment("Rev Table");
    const custId = await createCustomer(pool, "Imran");
    const s = await start(eq, custId);
    const { inv } = await endAndBill(s.id, { backdateMinutes: 60 });
    const total = Number(inv.total);
    const cash = await one<{ id: string }>(pool, "select * from record_payment($1,'cash',100,null,'manual',null,null,null,null,$2)", [inv.id, staff]);
    const credit = await one<{ id: string }>(pool, "select * from record_payment($1,'credit',$2,null,'manual',null,null,null,null,$3)", [inv.id, total - 100, staff]);
    expect((await one<{ status: string }>(pool, "select status from invoices where id = $1", [inv.id])).status).toBe("credit");

    const rev = await one<{ amount: string; kind: string }>(pool, "select * from reverse_payment($1, 'Customer paid cash instead', $2)", [credit.id, manager]);
    expect(rev.kind).toBe("reversal");
    expect(Number(rev.amount)).toBe(-(total - 100));
    const i = await one<{ status: string; balance_due: string; amount_credited: string }>(pool, "select * from invoices where id = $1", [inv.id]);
    expect(i.status).toBe("partially_paid");
    expect(Number(i.balance_due)).toBe(total - 100);
    expect(Number(i.amount_credited)).toBe(0);
    expect(Number((await one<{ balance: string }>(pool, "select balance from customer_balances where customer_id = $1", [custId])).balance)).toBe(0);
    await expectDbError(pool.query("select * from reverse_payment($1, 'again', $2)", [credit.id, manager]), "ALREADY_REVERSED");

    // Cannot cancel while money is applied; reverse cash then cancel
    await expectDbError(pool.query("select * from cancel_invoice($1, 'mistake', $2)", [inv.id, manager]), "INVOICE_HAS_PAYMENTS");
    await pool.query("select * from reverse_payment($1, 'refund', $2)", [cash.id, manager]);
    const c = await one<{ status: string; balance_due: string }>(pool, "select * from cancel_invoice($1, 'Billing mistake', $2)", [inv.id, manager]);
    expect(c).toMatchObject({ status: "cancelled", balance_due: "0.00" });
    expect(await status(eq)).toBe("available");
  });

  it("rejects an invoice whose F&B total differs from the stored order", async () => {
    const eq = await freshEquipment("Mismatch Table");
    const s = await start(eq);
    const prod = await one<{ id: string }>(pool, "select id from products where sku = 'SNK-001'");
    await pool.query("select add_order_item($1, null, $2, 1, $3)", [s.id, prod.id, staff]);
    const e = await one<{ started_at: string; ended_at: string; pricing_snapshot: PricingConfig }>(pool, "select to_json(started_at)#>>'{}' started_at, to_json(ended_at)#>>'{}' ended_at, pricing_snapshot from end_session($1,$2)", [s.id, staff]);
    const built = buildSessionInvoice({ pricing: e.pricing_snapshot, startedAt: e.started_at, endedAt: e.ended_at, rounds: 0, orderLines: [], discount: { type: "none" }, settings });
    await expectDbError(pool.query("select * from create_session_invoice($1,$2,$3,$4)", [s.id, JSON.stringify(built.invoice), JSON.stringify(built.items), staff]), "INVOICE_MISMATCH");
  });

  it("items cannot be added after the session ends", async () => {
    const eq = await freshEquipment("Closed Order Table");
    const s = await start(eq);
    await pool.query("select * from end_session($1,$2)", [s.id, staff]);
    const prod = await one<{ id: string }>(pool, "select id from products where sku = 'SNK-001'");
    await expectDbError(pool.query("select add_order_item($1, null, $2, 1, $3)", [s.id, prod.id, staff]), "SESSION_NOT_ACTIVE");
  });

  it("invoice numbers are sequential and gapless", async () => {
    const rows = (await pool.query("select invoice_number from invoices order by invoice_number")).rows.map((r) => Number(r.invoice_number.slice(4)));
    rows.forEach((n, i) => expect(n).toBe(i + 1));
  });

  it("per-round pricing bills games played", async () => {
    const eq = await freshEquipment("Carrom Board 1", "per_round", 0, 50);
    const s = await start(eq);
    await pool.query("update gaming_sessions set rounds = 3 where id = $1", [s.id]);
    const { inv } = await endAndBill(s.id);
    expect(Number(inv.total)).toBe(150);
  });

  it("release_equipment_on = 'invoice' frees equipment as soon as the bill is generated", async () => {
    await pool.query("update club_settings set release_equipment_on = 'invoice'");
    const eq = await freshEquipment("Instant Release Table");
    const s = await start(eq);
    await endAndBill(s.id, { backdateMinutes: 30 });
    expect(await status(eq)).toBe("available");
    await pool.query("update club_settings set release_equipment_on = 'payment'");
  });

  it("cancelling a mistaken session frees the equipment without a bill", async () => {
    const eq = await freshEquipment("Cancel Table");
    const s = await start(eq);
    await pool.query("select * from cancel_session($1,$2,'Started on wrong table')", [s.id, manager]);
    expect(await status(eq)).toBe("available");
    expect((await one<{ n: string }>(pool, "select count(*) n from invoices where session_id = $1", [s.id])).n).toBe("0");
  });
});

describe("counter (standalone) sales & inventory", () => {
  it("sells products, blocks negative stock, restores stock on quantity reduction", async () => {
    const order = await one<{ id: string }>(pool, "select * from create_standalone_order(null, 'Counter guest', $1)", [staff]);
    const p = await one<{ id: string; stock: number }>(pool, "insert into products (name, category_id, price, stock) select 'Limited Juice', id, 60, 3 from product_categories where name = 'Drinks' returning id, stock");
    const item = await one<{ id: string }>(pool, "select * from add_order_item(null, $1, $2, 2, $3)", [order.id, p.id, staff]);
    await expectDbError(pool.query("select * from add_order_item(null, $1, $2, 2, $3)", [order.id, p.id, staff]), "INSUFFICIENT_STOCK");
    expect((await one<{ stock: number }>(pool, "select stock from products where id = $1", [p.id])).stock).toBe(1);
    await pool.query("select * from set_order_item_quantity($1, 1, $2)", [item.id, staff]);
    expect((await one<{ stock: number }>(pool, "select stock from products where id = $1", [p.id])).stock).toBe(2);

    // Owner explicitly allows negative stock
    await pool.query("update club_settings set allow_negative_stock = true");
    await pool.query("select * from add_order_item(null, $1, $2, 4, $3)", [order.id, p.id, staff]);
    expect((await one<{ stock: number }>(pool, "select stock from products where id = $1", [p.id])).stock).toBe(-2);
    await pool.query("update club_settings set allow_negative_stock = false");

    // Checkout
    await pool.query("select * from close_order($1)", [order.id]);
    const items = (await pool.query("select product_id, product_name, unit_price::float8 unit_price, quantity from order_items where order_id = $1", [order.id])).rows;
    const built = buildOrderInvoice({ orderLines: items, discount: { type: "none" }, settings });
    const inv = await one<{ total: string; status: string }>(pool, "select * from create_order_invoice($1,$2,$3,$4)", [order.id, JSON.stringify(built.invoice), JSON.stringify(built.items), staff]);
    expect(Number(inv.total)).toBe(300); // 5 × ₹60
    const moves = (await pool.query("select reason, change from inventory_movements where product_id = $1 order by created_at", [p.id])).rows;
    expect(moves.map((m) => m.change)).toEqual([-2, 1, -4]);
  });

  it("cancelling an open counter order returns stock", async () => {
    const order = await one<{ id: string }>(pool, "select * from create_standalone_order(null, null, $1)", [staff]);
    const p = await one<{ id: string; stock: number }>(pool, "select id, stock from products where sku = 'FD-001'");
    await pool.query("select * from add_order_item(null, $1, $2, 3, $3)", [order.id, p.id, staff]);
    await pool.query("select * from cancel_order($1, $2)", [order.id, staff]);
    expect((await one<{ stock: number }>(pool, "select stock from products where id = $1", [p.id])).stock).toBe(p.stock);
  });
});
