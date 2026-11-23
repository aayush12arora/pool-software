import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv, publicEnv } from "@/lib/env";

let admin: SupabaseClient | null = null;

/**
 * Service-role client. SERVER ONLY — bypasses RLS. Use exclusively inside
 * route handlers / services after the caller has been authenticated and
 * authorized. The key is never sent to the browser.
 */
export function getAdminSupabase(): SupabaseClient {
  if (admin) return admin;
  assertPublicEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  admin = createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
