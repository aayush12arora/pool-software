/**
 * Mirrors public._invoice_status() in SQL — kept in TypeScript for UI
 * previews and unit tests. The database remains the source of truth.
 */
import { toPaise } from "@/lib/billing/money";

export type InvoiceStatus = "draft" | "pending" | "partially_paid" | "paid" | "credit" | "cancelled";
export type PaymentMethod = "cash" | "upi" | "card" | "credit";

export function deriveInvoiceStatus(total: number, paid: number, credited: number): InvoiceStatus {
  const balance = toPaise(total) - toPaise(paid) - toPaise(credited);
  if (balance <= 0 && toPaise(credited) > 0) return "credit";
  if (balance <= 0) return "paid";
  if (toPaise(paid) + toPaise(credited) > 0) return "partially_paid";
  return "pending";
}

export interface SplitLine {
  method: PaymentMethod;
  amount: number;
  reference?: string | null;
}

export interface SplitValidation {
  ok: boolean;
  errors: string[];
  totalPaise: number;
  remainingPaise: number;
  collectedPaise: number;
  creditPaise: number;
}

/** Validate a split payment against an invoice balance before submitting. */
export function validateSplitPayment(
  lines: SplitLine[],
  balanceDue: number,
  opts: { hasCustomer: boolean; enabledMethods: PaymentMethod[] },
): SplitValidation {
  const errors: string[] = [];
  const balance = toPaise(balanceDue);
  let total = 0;
  let credit = 0;
  if (lines.length === 0) errors.push("Add at least one payment line");
  lines.forEach((l, i) => {
    const p = toPaise(l.amount);
    if (!(p > 0)) errors.push(`Line ${i + 1}: amount must be greater than zero`);
    if (!opts.enabledMethods.includes(l.method)) errors.push(`Line ${i + 1}: ${l.method.toUpperCase()} is not enabled`);
    if (l.method === "credit" && !opts.hasCustomer) errors.push("Credit (udhaar) requires a registered customer");
    total += p;
    if (l.method === "credit") credit += p;
  });
  if (total > balance) errors.push("Payment total exceeds the balance due");
  return {
    ok: errors.length === 0,
    errors,
    totalPaise: total,
    remainingPaise: Math.max(0, balance - total),
    collectedPaise: total - credit,
    creditPaise: credit,
  };
}
