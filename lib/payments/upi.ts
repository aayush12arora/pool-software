/**
 * UPI deep-link (NPCI "upi://pay") builder.
 * The QR generated from this URI only *requests* a payment; it never marks an
 * invoice as paid. Payments are recorded only after gateway webhook
 * verification or manual confirmation by authorised staff.
 */
import { paiseToDecimalString, toPaise } from "@/lib/billing/money";

const VPA_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/;

export function isValidUpiId(vpa: string | null | undefined): boolean {
  return !!vpa && VPA_RE.test(vpa.trim());
}

/** RFC 3986 encoding (encodeURIComponent leaves !'()* unescaped). */
function enc(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Strip characters many UPI apps reject in name / note fields. */
function sanitizeText(value: string, max: number): string {
  return value.replace(/[^\p{L}\p{N} .,\-_/#&]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export interface UpiPaymentParams {
  vpa: string;
  payeeName: string;
  amount: number | string;
  transactionNote?: string;
  transactionRef?: string;
  currency?: "INR";
}

export function buildUpiUri(p: UpiPaymentParams): string {
  const vpa = p.vpa.trim();
  if (!isValidUpiId(vpa)) throw new Error("Invalid UPI ID");
  const paise = toPaise(p.amount);
  if (paise <= 0) throw new Error("UPI amount must be positive");
  const parts: string[] = [
    `pa=${enc(vpa)}`,
    `pn=${enc(sanitizeText(p.payeeName || "Merchant", 50) || "Merchant")}`,
    `am=${paiseToDecimalString(paise)}`,
    `cu=${p.currency ?? "INR"}`,
  ];
  if (p.transactionNote) parts.push(`tn=${enc(sanitizeText(p.transactionNote, 80))}`);
  if (p.transactionRef) parts.push(`tr=${enc(sanitizeText(p.transactionRef, 35).replace(/\s/g, ""))}`);
  return `upi://pay?${parts.join("&")}`;
}

/** Parse a UPI URI back into its parameters (used by tests and diagnostics). */
export function parseUpiUri(uri: string): Record<string, string> {
  if (!uri.startsWith("upi://pay?")) throw new Error("Not a UPI pay URI");
  const out: Record<string, string> = {};
  for (const pair of uri.slice("upi://pay?".length).split("&")) {
    const [k, v = ""] = pair.split("=");
    out[k] = decodeURIComponent(v);
  }
  return out;
}
