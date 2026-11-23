import { getServerSupabase } from "@/lib/supabase/server";
import { fail, ok, parseBody, toErrorResponse } from "@/lib/api/handler";
import { clientIp, rateLimit } from "@/lib/api/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations";
import { publicEnv } from "@/lib/env";

export async function POST(req: Request) {
  try {
    const rl = rateLimit(`forgot:${clientIp(req)}`, 5, 15 * 60_000);
    if (!rl.ok) return fail("Too many requests. Try again later.", 429, "RATE_LIMITED");
    const { email } = await parseBody(req, forgotPasswordSchema);
    const supabase = await getServerSupabase();
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${publicEnv.appUrl}/auth/callback?next=/reset-password` });
    // Same response whether or not the email exists (no account enumeration).
    return ok({ sent: true });
  } catch (e) {
    return toErrorResponse(e);
  }
}
