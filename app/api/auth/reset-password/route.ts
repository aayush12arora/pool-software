import { getServerSupabase } from "@/lib/supabase/server";
import { fail, ok, parseBody, toErrorResponse } from "@/lib/api/handler";
import { resetPasswordSchema } from "@/lib/validations";

export async function POST(req: Request) {
  try {
    const { password } = await parseBody(req, resetPasswordSchema);
    const supabase = await getServerSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return fail("Your reset link has expired. Request a new one.", 401, "UNAUTHORIZED");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return fail(error.message, 422, "VALIDATION");
    return ok({ updated: true });
  } catch (e) {
    return toErrorResponse(e);
  }
}
