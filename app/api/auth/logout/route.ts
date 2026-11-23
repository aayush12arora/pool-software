import { getServerSupabase } from "@/lib/supabase/server";
import { ok, toErrorResponse } from "@/lib/api/handler";

export async function POST() {
  try {
    const supabase = await getServerSupabase();
    await supabase.auth.signOut();
    return ok(null);
  } catch (e) {
    return toErrorResponse(e);
  }
}
