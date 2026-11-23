import "server-only";
import type { GamingSession } from "@/types/db";
import type { DiscountInput } from "@/lib/billing/types";
import { estimateSession } from "@/lib/billing/engine";
import { buildSessionInvoice, discountPercentOf } from "@/lib/billing/invoice";
import { AppError, forbidden } from "@/lib/api/errors";
import { maxDiscountPercent, type Role } from "@/lib/auth/permissions";
import { db, num, rpc, unwrap, unwrapOne } from "./db";
import { getSettings } from "./settings.service";
import { createCustomer } from "./customer.service";
import { audit } from "./audit.service";

export async function startSession(input: {
  equipment_id: string;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_mobile?: string | null;
  create_customer?: boolean;
  notes?: string | null;
  reservation_id?: string | null;
}, actor: { userId: string }, ip?: string) {
  let customerId = input.customer_id ?? null;
  if (!customerId && input.create_customer && input.customer_name) {
    // Reuse an existing customer with the same mobile instead of failing
    if (input.customer_mobile) {
      const existing = unwrap(await db().from("customers").select("id").eq("mobile", input.customer_mobile).maybeSingle()) as { id: string } | null;
      customerId = existing?.id ?? null;
    }
    if (!customerId) {
      const c = await createCustomer({ full_name: input.customer_name, mobile: input.customer_mobile ?? null }, actor.userId);
      customerId = c.id;
    }
  }
  const session = await rpc<GamingSession>("start_session", {
    p_equipment_id: input.equipment_id,
    p_customer_id: customerId,
    p_customer_name: input.customer_name ?? null,
    p_customer_mobile: input.customer_mobile ?? null,
    p_notes: input.notes ?? null,
    p_staff_id: actor.userId,
    p_reservation_id: input.reservation_id ?? null,
  });
  await audit({ actorId: actor.userId, action: "session.start", entityType: "gaming_session", entityId: session.id, details: { equipment_id: input.equipment_id, customer_id: customerId }, ip });
  return session;
}

export async function getSession(id: string) {
  const session = unwrapOne(await db().from("gaming_sessions").select("*, equipment:gaming_equipment(id, name, status)").eq("id", id).maybeSingle(), "Session") as GamingSession & { equipment: unknown };
  const order = unwrap(await db().from("orders").select("*, items:order_items(*)").eq("session_id", id).maybeSingle()) as { items: { line_total: number }[] } | null;
  const invoice = unwrap(await db().from("invoices").select("id, invoice_number, status, total, balance_due").eq("session_id", id).maybeSingle());
  return { session, order, invoice };
}

/** Server-computed live estimate using the database clock. */
export async function getSessionEstimate(id: string) {
  const { session, order } = await getSession(id);
  const nowRow = unwrap(await db().rpc("now_utc")) as string | null;
  const now = session.ended_at ?? nowRow ?? new Date().toISOString();
  const est = estimateSession(session.pricing_snapshot, session.started_at, now, session.rounds);
  const fnb = (order?.items ?? []).reduce((s, i) => s + num(i.line_total), 0);
  return { session_id: id, as_of: now, ...est, fnb_total: fnb, estimated_total: Math.round((est.charge + fnb) * 100) / 100 };
}

export async function listActiveSessions() {
  return unwrap(await db().from("gaming_sessions").select("*, equipment:gaming_equipment(id, name)").in("status", ["active", "ended"]).order("started_at")) as GamingSession[];
}

export async function listSessions(f: { status?: string; equipment_id?: string; customer_id?: string; start?: Date; end?: Date; limit: number; offset: number }) {
  let q = db().from("gaming_sessions").select("*, equipment:gaming_equipment(id, name), invoice:invoices(id, invoice_number, total, status)", { count: "exact" }).order("started_at", { ascending: false });
  if (f.status) q = q.eq("status", f.status);
  if (f.equipment_id) q = q.eq("equipment_id", f.equipment_id);
  if (f.customer_id) q = q.eq("customer_id", f.customer_id);
  if (f.start) q = q.gte("started_at", f.start.toISOString());
  if (f.end) q = q.lt("started_at", f.end.toISOString());
  const res = await q.range(f.offset, f.offset + f.limit - 1);
  return { rows: unwrap(res), count: res.count ?? 0 };
}

export async function updateRounds(id: string, rounds: number) {
  const s = unwrapOne(await db().from("gaming_sessions").update({ rounds }).eq("id", id).eq("status", "active").select().maybeSingle(), "Active session");
  return s;
}

/**
 * End a session and generate its invoice.
 *  1. end_session records the server end timestamp (idempotent) and freezes F&B.
 *  2. The billing engine computes charges from DB timestamps + pricing snapshot.
 *  3. create_session_invoice verifies F&B totals and inserts the invoice
 *     atomically, moving the equipment to payment-pending.
 */
export async function endSessionAndInvoice(
  id: string,
  input: { rounds?: number; discount: DiscountInput; notes?: string | null },
  actor: { userId: string; role: Role },
  ip?: string,
) {
  const settings = await getSettings();
  if (input.discount.type === "percent" && input.discount.value > maxDiscountPercent(actor.role, settings.staff_max_discount_percent)) {
    throw forbidden(`Discount exceeds your limit of ${settings.staff_max_discount_percent}%`);
  }
  const session = await rpc<GamingSession>("end_session", { p_session_id: id, p_staff_id: actor.userId, p_rounds: input.rounds ?? null });
  if (!session.ended_at) throw new AppError("Session end time missing", 500);

  const order = unwrap(await db().from("orders").select("id, items:order_items(product_id, product_name, unit_price, quantity)").eq("session_id", id).maybeSingle()) as
    | { items: { product_id: string; product_name: string; unit_price: number; quantity: number }[] }
    | null;

  const built = buildSessionInvoice({
    pricing: session.pricing_snapshot,
    startedAt: session.started_at,
    endedAt: session.ended_at,
    rounds: session.rounds,
    orderLines: (order?.items ?? []).map((i) => ({ ...i, unit_price: num(i.unit_price) })),
    discount: input.discount,
    settings,
    notes: input.notes,
  });

  const pct = discountPercentOf(built.totals.subtotalPaise, built.totals.discountPaise);
  if (pct > maxDiscountPercent(actor.role, settings.staff_max_discount_percent) + 1e-9) {
    throw forbidden(`Discount exceeds your limit of ${settings.staff_max_discount_percent}%`);
  }

  const invoice = await rpc<{ id: string; invoice_number: string; total: number }>("create_session_invoice", {
    p_session_id: id,
    p_invoice: built.invoice,
    p_items: built.items,
    p_staff_id: actor.userId,
  });
  await audit({ actorId: actor.userId, action: "session.end", entityType: "gaming_session", entityId: id, details: { invoice_id: invoice.id, invoice_number: invoice.invoice_number, total: invoice.total, discount: input.discount }, ip });
  return { session, invoice };
}

/** Preview the final bill without ending the session (uses DB time). */
export async function previewSessionBill(id: string, discount: DiscountInput, rounds?: number) {
  const settings = await getSettings();
  const { session, order } = await getSession(id);
  const nowRow = unwrap(await db().rpc("now_utc")) as string | null;
  const end = session.ended_at ?? nowRow ?? new Date().toISOString();
  const items = ((order as { items?: { product_id: string; product_name: string; unit_price: number; quantity: number }[] } | null)?.items ?? []);
  const built = buildSessionInvoice({
    pricing: session.pricing_snapshot,
    startedAt: session.started_at,
    endedAt: end,
    rounds: rounds ?? session.rounds,
    orderLines: items.map((i) => ({ ...i, unit_price: num(i.unit_price) })),
    discount,
    settings,
  });
  return { ...built.invoice, items: built.items, as_of: end };
}

export async function cancelSession(id: string, reason: string, actorId: string, ip?: string) {
  const s = await rpc<GamingSession>("cancel_session", { p_session_id: id, p_staff_id: actorId, p_reason: reason });
  await audit({ actorId, action: "session.cancel", entityType: "gaming_session", entityId: id, details: { reason }, ip });
  return s;
}
