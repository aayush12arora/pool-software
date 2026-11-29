import { describe, expect, it } from "vitest";
import { chooseQr } from "@/lib/payments/qr-choice";

const open = { balance_due: 500, status: "pending" };
const uri = "upi://pay?pa=club@ybl&am=500.00";
const img = "https://x.supabase.co/storage/v1/object/public/branding/payment-qr.png";

describe("payment QR choice", () => {
  it("dynamic mode shows the exact-amount UPI QR", () => {
    expect(chooseQr({ qr_mode: "dynamic", payment_qr_url: img, upi_enabled: true }, open, uri)).toEqual({ kind: "dynamic", uri });
  });
  it("uploaded mode shows the club's own QR image", () => {
    expect(chooseQr({ qr_mode: "uploaded", payment_qr_url: img, upi_enabled: true }, open, uri)).toEqual({ kind: "image", url: img });
  });
  it("falls back to the uploaded image when no UPI ID is configured", () => {
    expect(chooseQr({ qr_mode: "dynamic", payment_qr_url: img, upi_enabled: true }, open, null)).toEqual({ kind: "image", url: img });
  });
  it("shows nothing for settled or cancelled bills, or when nothing is configured", () => {
    expect(chooseQr({ qr_mode: "uploaded", payment_qr_url: img, upi_enabled: true }, { balance_due: 0, status: "paid" }, null).kind).toBe("none");
    expect(chooseQr({ qr_mode: "uploaded", payment_qr_url: img, upi_enabled: true }, { balance_due: 10, status: "cancelled" }, null).kind).toBe("none");
    expect(chooseQr({ qr_mode: "dynamic", payment_qr_url: null, upi_enabled: true }, open, null).kind).toBe("none");
  });
});
