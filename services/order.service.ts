import "server-only";
import type { DiscountInput } from "@/lib/billing/types";
import { buildOrderInvoice, discountPercentOf } from "@/lib/billing/invoice";
import { forbidden } from "@/lib/api/errors";
import { maxDiscountPercent, type Role } from "@/lib/auth/permissions";
import { db, num, rpc, unwrap, unwrapOne } from "./db";
import { getSettings } from "./settings.service";
import { audit } from "./audit.service";

export async function createStandaloneOrder(input: { customer_id?: string | null; customer_name?: string | null }, actorId: string) {
  return rpc<{ id: string }>("create_standalone_order", { p_customer_id: input.customer_id ?? null, p_customer_name: input.customer_name ?? null, p_staff_id: actorId });
}

export async function getOrder(id: string) {
  const o = unwrapOne(await db().from("orders").select("*, items:order_items(*)").eq("id", id).maybeSingle(), "Order") as { items: { line_total: number; unit_price: number }[] };
  return { ...o, items: o.items.map((i) => ({ ...i, unit_price: num(i.unit_price), line_total: num(i.line_total) })) };
}

export async function getSessionOrder(sessionId: string) {
  const o = unwrap(await db().from("orders").select("*, items:order_items(*)").eq("session_id", sessionId).maybeSingle()) as { items: { line_total: number; unit_price: number; created_at: string }[] } | null;
  if (!o) return { items: [], total: 0 };
  const items = o.items.map((i) => ({ ...i, unit_price: num(i.unit_price), line_total: num(i.line_total) })).sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { ...o, items, total: items.reduce((s, i) => s + i.line_total, 0) };
}

export async function listOpenOrders() {
  return unwrap(await db().from("orders").select("*, items:order_items(line_total)").eq("order_type", "standalone").eq("status", "open").order("created_at", { ascending: false }));
}

export async function addItem(input: { session_id?: string; order_id?: string; product_id: string; quantity: number }, actorId: string) {
  return rpc("add_order_item", {
    p_session_id: input.session_id ?? null,
    p_order_id: input.order_id ?? null,
    p_product_id: input.product_id,
    p_quantity: input.quantity,
    p_staff_id: actorId,
  });
}

export async function setItemQuantity(itemId: string, quantity: number, actorId: string) {
  return rpc("set_order_item_quantity", { p_item_id: itemId, p_quantity: quantity, p_staff_id: actorId });
}

export async function cancelOrder(id: string, actorId: string) {
  const o = await rpc("cancel_order", { p_order_id: id, p_staff_id: actorId });
  await audit({ actorId, action: "order.cancel", entityType: "order", entityId: id });
  return o;
}

/** Counter sale checkout: freeze order → compute → invoice. */
export async function checkoutOrder(id: string, input: { discount: DiscountInput; notes?: string | null }, actor: { userId: string; role: Role }, ip?: string) {
  const settings = await getSettings();
  const build = async () => {
    const order = await getOrder(id);
    return buildOrderInvoice({
      orderLines: order.items as unknown as { product_id: string; product_name: string; unit_price: number; quantity: number }[],
      discount: input.discount,
      settings,
      notes: input.notes,
    });
  };
  // Validate the discount before freezing the order so a rejected discount leaves it editable.
  const preview = await build();
  const pct = discountPercentOf(preview.totals.subtotalPaise, preview.totals.discountPaise);
  if (pct > maxDiscountPercent(actor.role, settings.staff_max_discount_percent) + 1e-9) {
    throw forbidden(`Discount exceeds your limit of ${settings.staff_max_discount_percent}%`);
  }
  await rpc("close_order", { p_order_id: id });
  const built = await build(); // recompute from the frozen order
  const invoice = await rpc<{ id: string; invoice_number: string; total: number }>("create_order_invoice", {
    p_order_id: id, p_invoice: built.invoice, p_items: built.items, p_staff_id: actor.userId,
  });
  await audit({ actorId: actor.userId, action: "order.checkout", entityType: "order", entityId: id, details: { invoice_id: invoice.id, total: invoice.total }, ip });
  return invoice;
}
