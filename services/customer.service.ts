import "server-only";
import type { Customer } from "@/types/db";
import { AppError } from "@/lib/api/errors";
import { db, num, unwrap, unwrapOne } from "./db";

function sanitizeSearch(q: string) {
  // Strip characters with meaning in PostgREST filter syntax
  return q.replace(/[%,()*\\:]/g, " ").trim();
}

export async function searchCustomers(opts: { q?: string; limit: number; offset: number; withDues?: boolean }) {
  if (opts.withDues) {
    let q = db().from("customer_balances").select("*", { count: "exact" }).gt("balance", 0).order("balance", { ascending: false });
    if (opts.q) {
      const s = sanitizeSearch(opts.q);
      q = q.or(`full_name.ilike.%${s}%,mobile.ilike.%${s}%`);
    }
    const res = await q.range(opts.offset, opts.offset + opts.limit - 1);
    const rows = unwrap(res) as { customer_id: string; full_name: string; mobile: string | null; balance: number; last_entry_at: string }[];
    return { rows: rows.map((r) => ({ id: r.customer_id, full_name: r.full_name, mobile: r.mobile, balance: num(r.balance), last_entry_at: r.last_entry_at })), count: res.count ?? rows.length };
  }
  let q = db().from("customers").select("*", { count: "exact" }).order("created_at", { ascending: false });
  if (opts.q) {
    const s = sanitizeSearch(opts.q);
    if (s) q = q.or(`full_name.ilike.%${s}%,mobile.ilike.%${s}%`);
  }
  const res = await q.range(opts.offset, opts.offset + opts.limit - 1);
  const rows = unwrap(res) as Customer[];
  const balances = await getBalances(rows.map((r) => r.id));
  return { rows: rows.map((r) => ({ ...r, balance: balances[r.id] ?? 0 })), count: res.count ?? rows.length };
}

export async function getBalances(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  const rows = unwrap(await db().from("customer_balances").select("customer_id, balance").in("customer_id", ids)) as { customer_id: string; balance: number }[];
  return Object.fromEntries(rows.map((r) => [r.customer_id, num(r.balance)]));
}

export async function createCustomer(input: { full_name: string; mobile?: string | null; notes?: string | null }, actorId: string): Promise<Customer> {
  if (input.mobile) {
    const existing = unwrap(await db().from("customers").select("id, full_name").eq("mobile", input.mobile).maybeSingle()) as { id: string; full_name: string } | null;
    if (existing) throw new AppError(`Mobile number already registered to ${existing.full_name}`, 409, "DUPLICATE");
  }
  return unwrapOne(await db().from("customers").insert({ ...input, created_by: actorId }).select().single()) as Customer;
}

export async function updateCustomer(id: string, input: Record<string, unknown>) {
  return unwrapOne(await db().from("customers").update(input).eq("id", id).select().maybeSingle(), "Customer") as Customer;
}

/** Full customer profile: stats, ledger, sessions, invoices, F&B purchases. */
export async function getCustomerProfile(id: string) {
  const customer = unwrapOne(await db().from("customers").select("*").eq("id", id).maybeSingle(), "Customer") as Customer;
  const [sessions, invoices, ledger, payments] = await Promise.all([
    db().from("gaming_sessions").select("id, equipment_id, status, started_at, ended_at, billed_minutes, gaming_charge, pricing_snapshot").eq("customer_id", id).order("started_at", { ascending: false }).limit(100),
    db().from("invoices").select("id, invoice_number, total, amount_paid, amount_credited, balance_due, status, created_at, equipment_name, fnb_charge, gaming_charge").eq("customer_id", id).order("created_at", { ascending: false }).limit(200),
    db().from("customer_ledger").select("*, staff:profiles(full_name)").eq("customer_id", id).order("created_at", { ascending: true }),
    db().from("payments").select("*").eq("customer_id", id).order("created_at", { ascending: false }).limit(200),
  ]);
  const inv = unwrap(invoices) as { id: string; total: number; amount_paid: number; status: string; fnb_charge: number }[];
  const sess = unwrap(sessions) as { status: string }[];
  const led = unwrap(ledger) as { debit: number; credit: number }[];
  const pays = unwrap(payments) as { method: string; amount: number }[];
  const invoiceIds = inv.map((i) => i.id);
  const fnbItems = invoiceIds.length
    ? (unwrap(await db().from("invoice_items").select("description, quantity, unit_price, amount, invoice_id, created_at").eq("item_type", "product").in("invoice_id", invoiceIds).order("created_at", { ascending: false }).limit(200)) as unknown[])
    : [];
  const live = inv.filter((i) => i.status !== "cancelled");
  const stats = {
    games_played: sess.filter((s) => s.status !== "cancelled").length,
    total_spending: live.reduce((s, i) => s + num(i.total), 0),
    total_paid: pays.filter((p) => p.method !== "credit").reduce((s, p) => s + num(p.amount), 0),
    outstanding: led.reduce((s, e) => s + num(e.debit) - num(e.credit), 0),
    fnb_spending: live.reduce((s, i) => s + num(i.fnb_charge), 0),
  };
  stats.outstanding = Math.round(stats.outstanding * 100) / 100;
  return { customer, stats, sessions: unwrap(sessions), invoices: inv, ledger: unwrap(ledger), payments: pays, fnb_items: fnbItems };
}
