import "server-only";
import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Role } from "./permissions";

export interface AuthContext {
  userId: string;
  email: string | null;
  fullName: string;
  role: Role;
}

/**
 * Resolve the signed-in, ACTIVE staff member for this request.
 * Uses auth.getUser() (validated with Supabase Auth, not just the cookie)
 * and reads the role from the database — never from client input.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await getServerSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  const { data: profile } = await getAdminSupabase()
    .from("profiles")
    .select("id, email, full_name, role, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) return null;
  return { userId: user.id, email: profile.email ?? user.email ?? null, fullName: profile.full_name || user.email || "", role: profile.role as Role };
});
