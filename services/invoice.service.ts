import "server-only";
import type { Invoice, InvoiceItem, Payment } from "@/types/db";
import { db, num, rpc, unwrap, unwrapOne } from "./db";
import { audit } from "./audit.service";
import { notFound } from "@/lib/api/errors";

const MONEY_FIELDS = ["gaming_charge", "fnb_charge", "subtotal", "discount_value", "discount_amount", "tax_rate", "tax_amount", "rounding_adjustment", "total", "amount_paid", "amount_credited", "balance_due", "hourly_rate", "duration_minutes"] as const;

export function normaliseInvoice<T extends Record<string, unknown>>(inv: T): Invoice {
  const out: Record<string, unknown> = { ...inv };
  for (const f of MONEY_FIELDS) if (f in out && out[f] !== null) out[f] = num(out[f]);
  return out as unknown as Invoice;
}

export async function getInvoiceDetail(id: string) {
  const inv = unwrap(await db().from("invoices").select("*").eq("id", id).maybeSingle());
  if (!inv) throw notFound("Invoice");
  return loadInvoiceRelations(normaliseInvoice(inv as Record<string, unknown>));
}

export async function getInvoiceByToken(token: string) {
  if (!/^[a-f0-9]{36}$/.test(token)) throw notFound("Invoice");
  const inv = unwrap(await db().from("invoices").select("*").eq("public_token", token).maybeSingle());
  if (!inv) throw notFound("Invoice");
  return loadInvoiceRelations(normaliseInvoice(inv as Record<string, unknown>));
}

async function loadInvoiceRelations(invoice: Invoice) {
  const [items, payments] = await Promise.all([
    db().from("invoice_items").select("*").eq("invoice_id", invoice.id).order("sort_order"),
    db().from("payments").select("*, staff:profiles(full_name)").eq("invoice_id", invoice.id).order("created_at"),
  ]);
  return {
    invoice,
    items: (unwrap(items) as InvoiceItem[]).map((i) => ({ ...i, quantity: num(i.quantity), unit_price: num(i.unit_price), amount: num(i.amount) })),
    payments: (unwrap(payments) as Payment[]).map((p) => ({ ...p, amount: num(p.amount) })),
  };
}

export async function listInvoices(f: { start?: Date; end?: Date; status?: string; customer_id?: string; q?: string; limit: number; offset: number }) {
  let q = db().from("invoices").select("id, invoice_number, customer_name, customer_mobile, equipment_name, category_name, total, amount_paid, amount_credited, balance_due, status, created_at, session_id, order_id", { count: "exact" }).order("created_at", { ascending: false });
  if (f.start) q = q.gte("created_at", f.start.toISOString());
  if (f.end) q = q.lt("created_at", f.end.toISOString());
  if (f.status) {
    if (f.status === "unpaid") q = q.in("status", ["pending", "partially_paid"]);
    else q = q.eq("status", f.status);
  }
  if (f.customer_id) q = q.eq("customer_id", f.customer_id);
  if (f.q) {
    const s = f.q.replace(/[%,()*\\:]/g, " ").trim();
    if (s) q = q.or(`invoice_number.ilike.%${s}%,customer_name.ilike.%${s}%,customer_mobile.ilike.%${s}%`);
  }
  const res = await q.range(f.offset, f.offset + f.limit - 1);
  return { rows: (unwrap(res) as Record<string, unknown>[]).map(normaliseInvoice), count: res.count ?? 0 };
}

export async function cancelInvoice(id: string, reason: string, actorId: string, ip?: string) {
  const inv = await rpc<Record<string, unknown>>("cancel_invoice", { p_invoice_id: id, p_reason: reason, p_staff_id: actorId });
  await audit({ actorId, action: "invoice.cancel", entityType: "invoice", entityId: id, details: { reason }, ip });
  return normaliseInvoice(inv);
}

export async function getInvoiceStatus(id: string) {
  const inv = unwrapOne(await db().from("invoices").select("id, status, total, amount_paid, amount_credited, balance_due").eq("id", id).maybeSingle(), "Invoice");
  return normaliseInvoice(inv as unknown as Record<string, unknown>);
}
