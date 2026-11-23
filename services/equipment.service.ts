import "server-only";
import type { Equipment, GameCategory, GamingSession } from "@/types/db";
import { db, num, rpc, unwrap, unwrapOne } from "./db";

export function normaliseEquipment<T extends Record<string, unknown>>(e: T): Equipment {
  return { ...(e as unknown as Equipment), hourly_rate: num(e.hourly_rate), per_session_rate: num(e.per_session_rate) };
}

export async function listCategories(includeInactive = false): Promise<GameCategory[]> {
  let q = db().from("game_categories").select("*").order("sort_order").order("name");
  if (!includeInactive) q = q.eq("is_active", true);
  return unwrap(await q) as GameCategory[];
}

export async function createCategory(input: Omit<GameCategory, "id">) {
  return unwrapOne(await db().from("game_categories").insert(input).select().single());
}

export async function updateCategory(id: string, input: Partial<GameCategory>) {
  return unwrapOne(await db().from("game_categories").update(input).eq("id", id).select().maybeSingle(), "Category");
}

export async function listEquipment(opts: { includeInactive?: boolean } = {}): Promise<Equipment[]> {
  let q = db().from("gaming_equipment").select("*, category:game_categories(*)").order("sort_order").order("name");
  if (!opts.includeInactive) q = q.neq("status", "disabled");
  return (unwrap(await q) as Record<string, unknown>[]).map(normaliseEquipment);
}

export async function getEquipment(id: string): Promise<Equipment> {
  return normaliseEquipment(unwrapOne(await db().from("gaming_equipment").select("*, category:game_categories(*)").eq("id", id).maybeSingle(), "Equipment"));
}

export async function createEquipment(input: Record<string, unknown>) {
  return normaliseEquipment(unwrapOne(await db().from("gaming_equipment").insert(input).select().single()));
}

export async function updateEquipment(id: string, input: Record<string, unknown>) {
  // status is never edited directly here — it is driven by sessions or set_equipment_status
  const { status: _s, ...rest } = input;
  void _s;
  return normaliseEquipment(unwrapOne(await db().from("gaming_equipment").update(rest).eq("id", id).select().maybeSingle(), "Equipment"));
}

export async function setEquipmentStatus(id: string, status: string, note: string | null | undefined) {
  return normaliseEquipment(await rpc<Record<string, unknown>>("set_equipment_status", { p_equipment_id: id, p_status: status, p_note: note ?? null }));
}

/** Equipment board: every equipment with its running / payment-pending session. */
export async function getEquipmentBoard() {
  const [equipment, sessionsRes, pendingRes] = await Promise.all([
    listEquipment({ includeInactive: true }),
    db().from("gaming_sessions").select("*").in("status", ["active", "ended"]),
    db()
      .from("invoices")
      .select("id, invoice_number, equipment_id, customer_name, total, balance_due, status, session_id, created_at")
      .in("status", ["pending", "partially_paid"])
      .not("session_id", "is", null),
  ]);
  const sessions = unwrap(sessionsRes) as GamingSession[];
  const pending = unwrap(pendingRes) as { equipment_id: string; created_at: string }[];
  const orderTotals = await sessionOrderTotals(sessions.map((s) => s.id));
  const serverTime = (unwrap(await db().rpc("now_utc")) as string | null) ?? new Date().toISOString();
  const board = equipment.map((e) => {
    const session = sessions.find((s) => s.equipment_id === e.id) ?? null;
    const invoice = e.status === "payment_pending"
      ? pending.filter((p) => p.equipment_id === e.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
      : null;
    return { ...e, session: session ? { ...session, fnb_total: orderTotals[session.id] ?? 0 } : null, pending_invoice: invoice };
  });
  return { server_time: serverTime, equipment: board };
}

export async function sessionOrderTotals(sessionIds: string[]): Promise<Record<string, number>> {
  if (sessionIds.length === 0) return {};
  const rows = unwrap(
    await db().from("orders").select("session_id, order_items(line_total)").in("session_id", sessionIds),
  ) as { session_id: string; order_items: { line_total: number }[] }[];
  const out: Record<string, number> = {};
  for (const r of rows) out[r.session_id] = r.order_items.reduce((s, i) => s + num(i.line_total), 0);
  return out;
}
