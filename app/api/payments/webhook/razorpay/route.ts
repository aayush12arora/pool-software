import { fail, ok } from "@/lib/api/handler";
import { clientIp, rateLimit } from "@/lib/api/rate-limit";
import { parseRazorpayCapturedEvent, verifyRazorpaySignature } from "@/lib/payments/razorpay";
import { recordGatewayPayment } from "@/services/payment.service";
import { AppError } from "@/lib/api/errors";

export const runtime = "nodejs";

/**
 * Razorpay webhook. The ONLY automated path that can mark an invoice paid,
 * and only after the HMAC signature over the raw body is verified.
 * Duplicate deliveries are absorbed by the gateway_payment_id unique key.
 */
export async function POST(req: Request) {
  const rl = rateLimit(`webhook:${clientIp(req)}`, 300, 60_000);
  if (!rl.ok) return fail("Rate limited", 429);
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return fail("Gateway not configured", 503);
  const raw = await req.text();
  if (!verifyRazorpaySignature(raw, req.headers.get("x-razorpay-signature"), secret)) {
    return fail("Invalid signature", 401);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("Invalid payload", 400);
  }
  const payment = parseRazorpayCapturedEvent(body);
  if (!payment) return ok({ ignored: true });
  try {
    const recorded = await recordGatewayPayment({ ...payment, gateway: "razorpay" });
    return ok({ payment_id: recorded.id });
  } catch (e) {
    // Settled/cancelled invoices or over-payments must be refunded manually — acknowledge so the
    // gateway stops retrying, and leave a trace in logs for reconciliation.
    if (e instanceof AppError && e.status < 500) {
      console.warn("[razorpay] payment not applied", payment.gatewayPaymentId, e.message);
      return ok({ applied: false, reason: e.message });
    }
    console.error("[razorpay] webhook failure", e);
    return fail("Temporary failure", 500);
  }
}
