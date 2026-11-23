import "server-only";
import type { Payment } from "@/types/db";
import { AppError, forbidden } from "@/lib/api/errors";
import { canVerifyUpi, can, type Role } from "@/lib/auth/permissions";
import { buildUpiUri, isValidUpiId } from "@/lib/payments/upi";
import { validateSplitPayment, type PaymentMethod } from "@/lib/payments/status";
import { db, num, rpc, unwrap } from "./db";
import { audit } from "./audit.service";
import { getSettings } from "./settings.service";
import { getInvoiceStatus } from "./invoice.service";

/**
 * Record one or more manual payments (split payment) against an invoice.
 * UPI lines require verification permission and a transaction reference —
 * staff must have confirmed the credit in the merchant account.
 */
export async function recordPayments(
  input: { invoice_id: string; splits: { method: PaymentMethod; amount: number; reference?: string | null }[]; idempotency_key: string; notes?: string | null },
  actor: { userId: string; role: Role },
  ip?: string,
) {
  const settings = await getSettings();
  const invoice = await getInvoiceStatus(input.invoice_id);
  const hasUpi = input.splits.some((s) => s.method === "upi");
  if (hasUpi && !canVerifyUpi(actor.role, settings.staff_can_verify_upi)) {
    throw forbidden("You are not allowed to confirm UPI payments");
  }
  if (input.splits.some((s) => s.method === "upi" && !s.reference)) {
    throw new AppError("Enter the UPI transaction reference (UTR) after checking the merchant account", 422, "VALIDATION");
  }
  const full = unwrap(await db().from("invoices").select("customer_id").eq("id", input.invoice_id).maybeSingle()) as { customer_id: string | null } | null;
  const v = validateSplitPayment(input.splits, invoice.balance_due, { hasCustomer: !!full?.customer_id, enabledMethods: settings.enabled_payment_methods });
  if (!v.ok) throw new AppError(v.errors[0], 422, "VALIDATION");

  const payments = await rpc<Payment[]>("record_split_payment", {
    p_invoice_id: input.invoice_id,
    p_splits: input.splits.map((s) => ({ method: s.method, amount: s.amount, reference: s.reference ?? null })),
    p_idempotency_key: input.idempotency_key,
    p_notes: input.notes ?? null,
    p_staff_id: actor.userId,
  });
  await audit({ actorId: actor.userId, action: "payment.record", entityType: "invoice", entityId: input.invoice_id, details: { splits: input.splits }, ip });
  return { payments: (payments ?? []).map((p) => ({ ...p, amount: num(p.amount) })), invoice: await getInvoiceStatus(input.invoice_id) };
}

/** Manual UPI verification by an authorised staff member (after checking the bank/merchant app). */
export async function verifyUpiPayment(
  input: { invoice_id: string; amount: number; reference: string; idempotency_key: string; notes?: string | null },
  actor: { userId: string; role: Role },
  ip?: string,
) {
  const settings = await getSettings();
  if (!canVerifyUpi(actor.role, settings.staff_can_verify_upi)) throw forbidden("You are not allowed to confirm UPI payments");
  const dup = unwrap(await db().from("payments").select("id, invoice_id").eq("method", "upi").eq("reference", input.reference).is("reverses_payment_id", null).limit(1)) as { id: string; invoice_id: string }[];
  if (dup.length && dup[0].invoice_id !== input.invoice_id) {
    throw new AppError("This UPI reference has already been used for another invoice", 409, "DUPLICATE");
  }
  const payment = await rpc<Payment>("record_payment", {
    p_invoice_id: input.invoice_id,
    p_method: "upi",
    p_amount: input.amount,
    p_reference: input.reference,
    p_verification_source: "manual",
    p_gateway: null,
    p_gateway_payment_id: null,
    p_idempotency_key: input.idempotency_key,
    p_notes: input.notes ?? null,
    p_staff_id: actor.userId,
  });
  await audit({ actorId: actor.userId, action: "payment.verify_upi", entityType: "invoice", entityId: input.invoice_id, details: { amount: input.amount, reference: input.reference }, ip });
  return { payment: { ...payment, amount: num(payment.amount) }, invoice: await getInvoiceStatus(input.invoice_id) };
}

/** Gateway-verified payment (signature already validated by the webhook route). */
export async function recordGatewayPayment(p: { invoiceId: string; amountPaise: number; method: "upi" | "card"; gatewayPaymentId: string; reference: string | null; gateway: string }) {
  const payment = await rpc<Payment>("record_payment", {
    p_invoice_id: p.invoiceId,
    p_method: p.method,
    p_amount: p.amountPaise / 100,
    p_reference: p.reference,
    p_verification_source: "gateway",
    p_gateway: p.gateway,
    p_gateway_payment_id: p.gatewayPaymentId,
    p_idempotency_key: `${p.gateway}:${p.gatewayPaymentId}`,
    p_notes: null,
    p_staff_id: null,
  });
  await audit({ actorId: null, action: "payment.gateway", entityType: "invoice", entityId: p.invoiceId, details: { gateway: p.gateway, gateway_payment_id: p.gatewayPaymentId, amount_paise: p.amountPaise } });
  return payment;
}

export async function reversePayment(id: string, reason: string, actor: { userId: string; role: Role }, ip?: string) {
  if (!can(actor.role, "payments.reverse")) throw forbidden();
  const reversal = await rpc<Payment>("reverse_payment", { p_payment_id: id, p_reason: reason, p_staff_id: actor.userId });
  await audit({ actorId: actor.userId, action: "payment.reverse", entityType: "payment", entityId: id, details: { reason, reversal_id: reversal.id }, ip });
  return reversal;
}

export async function listPayments(f: { start?: Date; end?: Date; method?: string; customer_id?: string; limit: number; offset: number }) {
  let q = db().from("payments").select("*, invoice:invoices(invoice_number, customer_name), customer:customers(full_name), staff:profiles(full_name)", { count: "exact" }).order("created_at", { ascending: false });
  if (f.start) q = q.gte("created_at", f.start.toISOString());
  if (f.end) q = q.lt("created_at", f.end.toISOString());
  if (f.method) q = q.eq("method", f.method);
  if (f.customer_id) q = q.eq("customer_id", f.customer_id);
  const res = await q.range(f.offset, f.offset + f.limit - 1);
  return { rows: (unwrap(res) as Payment[]).map((p) => ({ ...p, amount: num(p.amount) })), count: res.count ?? 0 };
}

/** UPI deep link for an invoice's outstanding balance, or null when UPI isn't configured. */
export function upiLinkFor(settings: { upi_enabled: boolean; upi_id: string | null; upi_merchant_name: string | null; club_name: string }, invoice: { invoice_number: string; balance_due: number; status: string }) {
  if (!settings.upi_enabled || !isValidUpiId(settings.upi_id) || invoice.balance_due <= 0 || invoice.status === "cancelled") return null;
  return buildUpiUri({
    vpa: settings.upi_id!,
    payeeName: settings.upi_merchant_name || settings.club_name,
    amount: invoice.balance_due,
    transactionNote: `Invoice ${invoice.invoice_number}`,
    transactionRef: invoice.invoice_number,
  });
}
