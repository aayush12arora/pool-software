import "server-only";
import { AppError } from "@/lib/api/errors";
import { db, unwrap, unwrapOne } from "./db";
import { audit } from "./audit.service";

export async function listStaff() {
  return unwrap(await db().from("profiles").select("*").order("created_at"));
}

/** Owner creates a staff login. Uses the Auth admin API (service role, server only). */
export async function createStaff(input: { email: string; full_name: string; phone?: string | null; role: string; password: string }, actorId: string, ip?: string) {
  const { data, error } = await db().auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.full_name },
  });
  if (error || !data.user) {
    throw new AppError(error?.message?.includes("already") ? "A user with this email already exists" : "Could not create the staff account", 409);
  }
  // handle_new_user() inserted an inactive profile; activate it with the chosen role.
  const profile = unwrapOne(
    await db().from("profiles").upsert({ id: data.user.id, email: input.email, full_name: input.full_name, phone: input.phone ?? null, role: input.role, is_active: true }).select().single(),
  );
  await audit({ actorId, action: "staff.create", entityType: "profile", entityId: data.user.id, details: { email: input.email, role: input.role }, ip });
  return profile;
}

export async function updateStaff(id: string, input: { full_name?: string; phone?: string | null; role?: string; is_active?: boolean }, actorId: string, ip?: string) {
  if (id === actorId && (input.is_active === false || (input.role && input.role !== "owner"))) {
    throw new AppError("You cannot disable or demote your own account", 422);
  }
  if (input.is_active === false || (input.role && input.role !== "owner")) {
    const owners = unwrap(await db().from("profiles").select("id").eq("role", "owner").eq("is_active", true)) as { id: string }[];
    if (owners.length === 1 && owners[0].id === id) throw new AppError("At least one active owner is required", 422);
  }
  const profile = unwrapOne(await db().from("profiles").update(input).eq("id", id).select().maybeSingle(), "Staff member");
  if (input.is_active === false) {
    // Revoke all refresh tokens so the user is signed out everywhere.
    await db().auth.admin.signOut(id).catch(() => undefined);
    await db().auth.admin.updateUserById(id, { ban_duration: "876000h" }).catch(() => undefined);
  } else if (input.is_active === true) {
    await db().auth.admin.updateUserById(id, { ban_duration: "none" }).catch(() => undefined);
  }
  await audit({ actorId, action: "staff.update", entityType: "profile", entityId: id, details: input, ip });
  return profile;
}

export async function staffActivity(id: string) {
  const [logs, sessions, payments] = await Promise.all([
    db().from("audit_logs").select("*").eq("actor_id", id).order("created_at", { ascending: false }).limit(100),
    db().from("gaming_sessions").select("id", { count: "exact", head: true }).eq("started_by", id),
    db().from("payments").select("id", { count: "exact", head: true }).eq("received_by", id),
  ]);
  return { logs: unwrap(logs), sessions_started: sessions.count ?? 0, payments_received: payments.count ?? 0 };
}
