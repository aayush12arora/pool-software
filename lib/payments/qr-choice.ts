/**
 * Decide which payment QR customers see on a bill.
 *  - "uploaded" mode shows the club's own QR image (customer enters the amount).
 *  - "dynamic" mode shows a per-bill UPI QR with the exact amount pre-filled,
 *    falling back to the uploaded image if no valid UPI ID is configured.
 * Either way, showing a QR never marks anything paid.
 */
export type QrChoice = { kind: "dynamic"; uri: string } | { kind: "image"; url: string } | { kind: "none" };

export function chooseQr(
  s: { qr_mode: "dynamic" | "uploaded"; payment_qr_url: string | null; upi_enabled: boolean },
  invoice: { balance_due: number; status: string },
  upiUri: string | null,
): QrChoice {
  if (invoice.balance_due <= 0 || invoice.status === "cancelled") return { kind: "none" };
  if (s.qr_mode === "uploaded" && s.payment_qr_url) return { kind: "image", url: s.payment_qr_url };
  if (upiUri) return { kind: "dynamic", uri: upiUri };
  if (s.payment_qr_url) return { kind: "image", url: s.payment_qr_url };
  return { kind: "none" };
}
