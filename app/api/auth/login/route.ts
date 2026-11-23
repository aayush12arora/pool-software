import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { fail, ok, parseBody, toErrorResponse } from "@/lib/api/handler";
import { clientIp, rateLimit } from "@/lib/api/rate-limit";
import { loginSchema } from "@/lib/validations";
import { audit } from "@/services/audit.service";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`login:${ip}`, 10, 5 * 60_000);
    if (!rl.ok) return fail("Too many login attempts. Try again in a few minutes.", 429, "RATE_LIMITED");
    const { email, password } = await parseBody(req, loginSchema);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) return fail("Invalid email or password", 401, "INVALID_CREDENTIALS");
    const { data: profile } = await getAdminSupabase().from("profiles").select("is_active, role").eq("id", data.user.id).maybeSingle();
    if (!profile?.is_active) {
      await supabase.auth.signOut();
      return fail("Your account is disabled. Contact the club owner.", 403, "ACCOUNT_DISABLED");
    }
    await audit({ actorId: data.user.id, action: "auth.login", entityType: "profile", entityId: data.user.id, ip });
    return ok({ role: profile.role });
  } catch (e) {
    return toErrorResponse(e);
  }
}
