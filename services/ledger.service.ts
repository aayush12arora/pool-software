import "server-only";
import type { LedgerEntry, Payment } from "@/types/db";
import { db, num, rpc, unwrap } from "./db";
import { audit } from "./audit.service";
import { runningBalances } from "@/lib/ledger/balance";

export async function getLedger(customerId: string) {
  const rows = unwrap(await db().from("customer_ledger").select("*, staff:profiles(full_name), invoice:invoices(invoice_number)").eq("customer_id", customerId).order("created_at")) as LedgerEntry[];
  const normalised = rows.map((r) => ({ ...r, debit: num(r.debit), credit: num(r.credit), balance_after: num(r.balance_after) }));
  const withRunning = runningBalances(normalised);
  const balance = withRunning.length ? withRunning[withRunning.length - 1].running_balance : 0;
  return { entries: withRunning, balance };
}

export async function recordRepayment(
  input: { customer_id: string; amount: number; method: "cash" | "upi" | "card"; reference?: string | null; idempotency_key: string; notes?: string | null },
  actorId: string,
  ip?: string,
) {
  const payment = await rpc<Payment>("record_repayment", {
    p_customer_id: input.customer_id,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: input.reference ?? null,
    p_idempotency_key: input.idempotency_key,
    p_notes: input.notes ?? null,
    p_staff_id: actorId,
  });
  await audit({ actorId, action: "ledger.repayment", entityType: "customer", entityId: input.customer_id, details: { amount: input.amount, method: input.method }, ip });
  return { ...payment, amount: num(payment.amount) };
}

export async function addAdjustment(input: { customer_id: string; type: "adjustment_debit" | "adjustment_credit"; amount: number; description: string }, actorId: string, ip?: string) {
  const entry = await rpc<LedgerEntry>("ledger_adjustment", {
    p_customer_id: input.customer_id,
    p_type: input.type,
    p_amount: input.amount,
    p_description: input.description,
    p_staff_id: actorId,
  });
  await audit({ actorId, action: "ledger.adjustment", entityType: "customer", entityId: input.customer_id, details: input, ip });
  return entry;
}

export async function outstandingSummary() {
  const rows = unwrap(await db().from("customer_balances").select("*").gt("balance", 0).order("balance", { ascending: false })) as { customer_id: string; full_name: string; mobile: string | null; balance: number; last_entry_at: string }[];
  const list = rows.map((r) => ({ ...r, balance: num(r.balance) }));
  return { customers: list, total: Math.round(list.reduce((s, r) => s + r.balance, 0) * 100) / 100, count: list.length };
}

export async function recentCreditTransactions(limit = 10) {
  return unwrap(await db().from("customer_ledger").select("*, customer:customers(full_name)").order("created_at", { ascending: false }).limit(limit));
}
