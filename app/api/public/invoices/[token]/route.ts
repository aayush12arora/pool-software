import { fail, ok, toErrorResponse } from "@/lib/api/handler";
import { clientIp, rateLimit } from "@/lib/api/rate-limit";
import { getInvoiceByToken } from "@/services/invoice.service";

export const dynamic = "force-dynamic";

/**
 * Public, read-only payment status for the customer payment page.
 * Addressed by an unguessable 144-bit token; exposes no internal IDs or staff data.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const rl = rateLimit(`public-invoice:${clientIp(req)}`, 120, 60_000);
    if (!rl.ok) return fail("Too many requests", 429);
    const { token } = await ctx.params;
    const { invoice } = await getInvoiceByToken(token);
    return ok({ status: invoice.status, total: invoice.total, balance_due: invoice.balance_due, amount_paid: invoice.amount_paid });
  } catch (e) {
    return toErrorResponse(e);
  }
}
