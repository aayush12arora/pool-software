import { describe, expect, it } from "vitest";
import { buildOrderInvoice, buildSessionInvoice, discountPercentOf } from "@/lib/billing/invoice";
import type { PricingConfig } from "@/lib/billing/types";

const pricing: PricingConfig = { pricing_model: "hourly", hourly_rate: 300, per_session_rate: 0, minimum_duration: 15, billing_increment: 1, rounding_policy: "up", rate_configuration: {}, equipment_name: "Pool Table 1", category_name: "Pool" };
const settings = { tax_enabled: true, tax_name: "GST", tax_rate: 18, total_rounding: "none" as const };

describe("session invoice builder", () => {
  const built = buildSessionInvoice({
    pricing,
    startedAt: "2026-11-23T10:00:00Z",
    endedAt: "2026-11-23T11:30:00Z",
    rounds: 0,
    orderLines: [
      { product_id: "p1", product_name: "Soft Drink", unit_price: 40, quantity: 3 },
      { product_id: "p2", product_name: "Chips", unit_price: 30, quantity: 1 },
    ],
    discount: { type: "amount", value: 50 },
    settings,
  });

  it("produces a gaming line plus one line per product", () => {
    expect(built.items).toHaveLength(3);
    expect(built.items[0]).toMatchObject({ item_type: "gaming", amount: 450 });
    expect(built.items[1]).toMatchObject({ item_type: "product", quantity: 3, unit_price: 40, amount: 120 });
  });
  it("items always add up to the subtotal (DB invariant)", () => {
    const sum = built.items.reduce((s, i) => s + Number(i.amount), 0);
    expect(sum).toBe(built.invoice.subtotal);
  });
  it("satisfies total = subtotal − discount + tax + rounding", () => {
    const i = built.invoice as Record<string, number>;
    expect(i.gaming_charge).toBe(450);
    expect(i.fnb_charge).toBe(150);
    expect(i.subtotal).toBe(600);
    expect(i.discount_amount).toBe(50);
    expect(i.tax_amount).toBe(99);
    expect(i.total).toBe(649);
    expect(Math.round((i.subtotal - i.discount_amount + i.tax_amount + i.rounding_adjustment) * 100)).toBe(Math.round(i.total * 100));
  });
  it("records duration details for the receipt", () => {
    expect(built.invoice).toMatchObject({ duration_minutes: 90, billed_minutes: 90, equipment_name: "Pool Table 1", category_name: "Pool", pricing_model: "hourly" });
  });
});

describe("counter sale invoice builder", () => {
  it("has no gaming charge", () => {
    const b = buildOrderInvoice({ orderLines: [{ product_id: "p", product_name: "Burger", unit_price: 160, quantity: 2 }], discount: { type: "none" }, settings: { ...settings, tax_enabled: false } });
    expect(b.invoice).toMatchObject({ gaming_charge: 0, fnb_charge: 320, total: 320 });
    expect(b.items).toHaveLength(1);
  });
});

describe("discount limit helper", () => {
  it("computes effective discount percentage", () => {
    expect(discountPercentOf(10000, 1500)).toBe(15);
    expect(discountPercentOf(0, 0)).toBe(0);
  });
});
