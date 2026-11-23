import "server-only";
import { db } from "./db";

export async function audit(entry: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ip?: string | null;
}) {
  const { error } = await db().from("audit_logs").insert({
    actor_id: entry.actorId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    details: entry.details ?? {},
    ip_address: entry.ip ?? null,
  });
  // Audit failures must never break the business operation, but are logged.
  if (error) console.error("[audit] failed to write audit log", error.message);
}

export async function listAuditLogs(opts: { actorId?: string; limit?: number }) {
  let q = db().from("audit_logs").select("*").order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  if (opts.actorId) q = q.eq("actor_id", opts.actorId);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}
