import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { fromDbError, notFound } from "@/lib/api/errors";

export const db = () => getAdminSupabase();

/** Unwrap a Supabase response, throwing a safe AppError on failure. */
export function unwrap<T>(res: { data: T | null; error: { message: string; code?: string } | null }, fallback?: string): T {
  if (res.error) throw fromDbError(res.error, fallback);
  return res.data as T;
}

export function unwrapOne<T>(res: { data: T | null; error: { message: string; code?: string } | null }, what = "Record"): NonNullable<T> {
  if (res.error) throw fromDbError(res.error);
  if (!res.data) throw notFound(what);
  return res.data as NonNullable<T>;
}

/** Call a transactional Postgres function. */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await db().rpc(fn, args);
  if (res.error) throw fromDbError(res.error);
  return res.data as T;
}

/** Supabase returns numeric columns as numbers or strings depending on size; normalise. */
export function num(v: unknown): number {
  if (v === null || v === undefined) return 0;
  return typeof v === "number" ? v : Number(v);
}
