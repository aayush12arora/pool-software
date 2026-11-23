/**
 * Razorpay webhook verification. Razorpay signs the raw request body with
 * HMAC-SHA256 using the webhook secret and sends it in X-Razorpay-Signature.
 * Any other UPI/PSP provider can be added by implementing the same shape.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyRazorpaySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface VerifiedGatewayPayment {
  gatewayPaymentId: string;
  invoiceId: string;
  amountPaise: number;
  method: "upi" | "card";
  reference: string | null;
}

/**
 * Extract a captured payment from a Razorpay `payment.captured` event.
 * The invoice id must be present in payment notes (`notes.invoice_id`),
 * which our checkout/payment-link creation sets.
 */
export function parseRazorpayCapturedEvent(body: unknown): VerifiedGatewayPayment | null {
  const evt = body as {
    event?: string;
    payload?: { payment?: { entity?: Record<string, unknown> } };
  };
  if (evt?.event !== "payment.captured") return null;
  const p = evt.payload?.payment?.entity;
  if (!p || p.status !== "captured" || p.currency !== "INR") return null;
  const notes = (p.notes ?? {}) as Record<string, string>;
  const invoiceId = notes.invoice_id;
  if (!invoiceId || typeof p.id !== "string" || typeof p.amount !== "number") return null;
  const acquirer = (p.acquirer_data ?? {}) as Record<string, string>;
  return {
    gatewayPaymentId: p.id,
    invoiceId,
    amountPaise: p.amount,
    method: p.method === "card" ? "card" : "upi",
    reference: acquirer.upi_transaction_id ?? acquirer.rrn ?? null,
  };
}
