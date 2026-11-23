import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { deriveInvoiceStatus, validateSplitPayment } from "@/lib/payments/status";
import { parseRazorpayCapturedEvent, verifyRazorpaySignature } from "@/lib/payments/razorpay";

const ALL = ["cash", "upi", "card", "credit"] as ("cash" | "upi" | "card" | "credit")[];

describe("invoice status derivation", () => {
  it("pending → partially paid → paid", () => {
    expect(deriveInvoiceStatus(600, 0, 0)).toBe("pending");
    expect(deriveInvoiceStatus(600, 200, 0)).toBe("partially_paid");
    expect(deriveInvoiceStatus(600, 600, 0)).toBe("paid");
  });
  it("is 'credit' when fully settled with some udhaar", () => {
    expect(deriveInvoiceStatus(600, 500, 100)).toBe("credit");
    expect(deriveInvoiceStatus(600, 0, 300)).toBe("partially_paid");
  });
});

describe("split payment validation", () => {
  it("accepts ₹200 cash + ₹300 UPI + ₹100 credit on a ₹600 bill", () => {
    const v = validateSplitPayment([{ method: "cash", amount: 200 }, { method: "upi", amount: 300 }, { method: "credit", amount: 100 }], 600, { hasCustomer: true, enabledMethods: ALL });
    expect(v.ok).toBe(true);
    expect(v.collectedPaise).toBe(50000);
    expect(v.creditPaise).toBe(10000);
    expect(v.remainingPaise).toBe(0);
  });
  it("allows partial payments", () => {
    const v = validateSplitPayment([{ method: "cash", amount: 250 }], 600, { hasCustomer: false, enabledMethods: ALL });
    expect(v.ok).toBe(true);
    expect(v.remainingPaise).toBe(35000);
  });
  it("rejects overpayment", () => {
    expect(validateSplitPayment([{ method: "cash", amount: 400 }, { method: "card", amount: 201 }], 600, { hasCustomer: true, enabledMethods: ALL }).ok).toBe(false);
  });
  it("rejects credit for walk-in customers", () => {
    const v = validateSplitPayment([{ method: "credit", amount: 100 }], 600, { hasCustomer: false, enabledMethods: ALL });
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toMatch(/registered customer/);
  });
  it("rejects disabled methods and zero amounts", () => {
    expect(validateSplitPayment([{ method: "card", amount: 100 }], 600, { hasCustomer: true, enabledMethods: ["cash"] }).ok).toBe(false);
    expect(validateSplitPayment([{ method: "cash", amount: 0 }], 600, { hasCustomer: true, enabledMethods: ALL }).ok).toBe(false);
  });
});

describe("Razorpay webhook verification", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_123", amount: 64900, currency: "INR", status: "captured", method: "upi", notes: { invoice_id: "11111111-1111-1111-1111-111111111111" }, acquirer_data: { upi_transaction_id: "UTR999" } } } },
  });
  const sig = createHmac("sha256", secret).update(body).digest("hex");

  it("accepts a correctly signed payload", () => {
    expect(verifyRazorpaySignature(body, sig, secret)).toBe(true);
  });
  it("rejects tampered payloads, wrong secrets and missing signatures", () => {
    expect(verifyRazorpaySignature(body.replace("64900", "1"), sig, secret)).toBe(false);
    expect(verifyRazorpaySignature(body, sig, "other")).toBe(false);
    expect(verifyRazorpaySignature(body, null, secret)).toBe(false);
  });
  it("extracts the captured payment", () => {
    expect(parseRazorpayCapturedEvent(JSON.parse(body))).toEqual({ gatewayPaymentId: "pay_123", invoiceId: "11111111-1111-1111-1111-111111111111", amountPaise: 64900, method: "upi", reference: "UTR999" });
  });
  it("ignores non-captured events", () => {
    expect(parseRazorpayCapturedEvent({ event: "payment.failed" })).toBeNull();
  });
});
