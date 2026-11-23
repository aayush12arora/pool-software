import "server-only";
import { db, unwrap, unwrapOne } from "./db";
import { audit } from "./audit.service";

export async function listReservations(opts: { from?: Date; includePast?: boolean }) {
  let q = db().from("reservations").select("*, equipment:gaming_equipment(id, name)").order("starts_at");
  if (!opts.includePast) q = q.gte("ends_at", (opts.from ?? new Date()).toISOString());
  return unwrap(await q.limit(200));
}

export async function createReservation(input: Record<string, unknown> & { customer_id?: string | null; customer_name?: string | null; customer_mobile?: string | null }, actorId: string) {
  let name = input.customer_name ?? null;
  let mobile = input.customer_mobile ?? null;
  if (input.customer_id) {
    const c = unwrapOne(await db().from("customers").select("full_name, mobile").eq("id", input.customer_id).maybeSingle(), "Customer") as { full_name: string; mobile: string | null };
    name = c.full_name;
    mobile = c.mobile;
  }
  const r = unwrapOne(await db().from("reservations").insert({ ...input, customer_name: name, customer_mobile: mobile, created_by: actorId }).select().single()) as { id: string };
  await audit({ actorId, action: "reservation.create", entityType: "reservation", entityId: r.id, details: input });
  return r;
}

export async function updateReservationStatus(id: string, status: "cancelled" | "no_show", actorId: string) {
  const r = unwrapOne(await db().from("reservations").update({ status }).eq("id", id).eq("status", "booked").select().maybeSingle(), "Booked reservation");
  await audit({ actorId, action: `reservation.${status}`, entityType: "reservation", entityId: id });
  return r;
}
