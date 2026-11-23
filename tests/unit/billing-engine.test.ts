import { describe, expect, it } from "vitest";
import { billableMinutes, calculateGamingCharge, calculateInvoiceTotals, calculateDiscount, roundToIncrement, elapsedMinutes } from "@/lib/billing/engine";
import type { PricingConfig } from "@/lib/billing/types";
import { toPaise, fromPaise, paiseToDecimalString } from "@/lib/billing/money";

const T0 = "2026-11-23T10:00:00.000Z";
const at = (min: number, sec = 0) => new Date(new Date(T0).getTime() + min * 60_000 + sec * 1000).toISOString();

const hourly = (over: Partial<PricingConfig> = {}): PricingConfig => ({
  pricing_model: "hourly", hourly_rate: 300, per_session_rate: 0, minimum_duration: 0, billing_increment: 1, rounding_policy: "up", rate_configuration: {}, equipment_name: "Pool Table 1", ...over,
});

describe("money helpers", () => {
  it("converts rupees to integer paise without float drift", () => {
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise("199.99")).toBe(19999);
    expect(fromPaise(45000)).toBe(450);
    expect(paiseToDecimalString(45005)).toBe("450.05");
    expect(paiseToDecimalString(7)).toBe("0.07");
  });
  it("rejects non-numeric values", () => {
    expect(() => toPaise("abc")).toThrow();
  });
});

describe("rounding to billing increments", () => {
  it("rounds up any started block", () => {
    expect(roundToIncrement(61, 15, "up")).toBe(75);
    expect(roundToIncrement(60, 15, "up")).toBe(60);
    expect(roundToIncrement(0.5, 30, "up")).toBe(30);
  });
  it("rounds down to completed blocks", () => {
    expect(roundToIncrement(74, 15, "down")).toBe(60);
    expect(roundToIncrement(14.9, 15, "down")).toBe(0);
  });
  it("rounds to the nearest block (half rounds up)", () => {
    expect(roundToIncrement(67, 15, "nearest")).toBe(60);
    expect(roundToIncrement(67.5, 15, "nearest")).toBe(75);
  });
  it("honours grace minutes when rounding up", () => {
    expect(roundToIncrement(63, 15, "up", 5)).toBe(60);
    expect(roundToIncrement(66, 15, "up", 5)).toBe(75);
  });
  it("applies the minimum billing duration", () => {
    expect(billableMinutes(5, { minimum_duration: 30, billing_increment: 1, rounding_policy: "up", rate_configuration: {} })).toBe(30);
    expect(billableMinutes(45, { minimum_duration: 30, billing_increment: 1, rounding_policy: "up", rate_configuration: {} })).toBe(45);
  });
});

describe("hourly billing", () => {
  it("prorates per minute: ₹300/h for 1h30m = ₹450", () => {
    const r = calculateGamingCharge(hourly(), T0, at(90));
    expect(r.chargePaise).toBe(45000);
    expect(r.billedMinutes).toBe(90);
    expect(r.actualMinutes).toBe(90);
  });
  it("charges a started minute when rounding up (90m 10s → 91 min)", () => {
    const r = calculateGamingCharge(hourly(), T0, at(90, 10));
    expect(r.billedMinutes).toBe(91);
    expect(r.chargePaise).toBe(45500);
  });
  it("15-minute increments", () => {
    expect(calculateGamingCharge(hourly({ billing_increment: 15 }), T0, at(62)).chargePaise).toBe(37500); // 75 min
  });
  it("30-minute increments", () => {
    expect(calculateGamingCharge(hourly({ billing_increment: 30 }), T0, at(62)).chargePaise).toBe(45000); // 90 min
    expect(calculateGamingCharge(hourly({ billing_increment: 30, rounding_policy: "down" }), T0, at(62)).chargePaise).toBe(30000);
  });
  it("hourly increments", () => {
    expect(calculateGamingCharge(hourly({ billing_increment: 60 }), T0, at(61)).chargePaise).toBe(60000);
    expect(calculateGamingCharge(hourly({ billing_increment: 60, rounding_policy: "nearest" }), T0, at(89)).chargePaise).toBe(30000);
    expect(calculateGamingCharge(hourly({ billing_increment: 60, rounding_policy: "nearest" }), T0, at(90)).chargePaise).toBe(60000);
  });
  it("minimum duration: 5 minutes on a 30-min minimum snooker table @ ₹400 = ₹200", () => {
    expect(calculateGamingCharge(hourly({ hourly_rate: 400, minimum_duration: 30 }), T0, at(5)).chargePaise).toBe(20000);
  });
  it("odd rates round to the nearest paisa", () => {
    // ₹250/h × 7 min = 29.1666… → ₹29.17
    expect(calculateGamingCharge(hourly({ hourly_rate: 250 }), T0, at(7)).chargePaise).toBe(2917);
  });
  it("zero-length session with no minimum costs nothing", () => {
    expect(calculateGamingCharge(hourly(), T0, T0).chargePaise).toBe(0);
  });
  it("never produces negative durations when clocks are reversed", () => {
    expect(elapsedMinutes(at(10), T0)).toBe(0);
  });
});

describe("other pricing models", () => {
  it("per-minute pricing", () => {
    const cfg: PricingConfig = { ...hourly(), pricing_model: "per_minute", rate_configuration: { per_minute_rate: 4 } };
    expect(calculateGamingCharge(cfg, T0, at(37)).chargePaise).toBe(37 * 400);
  });
  it("fixed package: air hockey ₹100 per 15 minutes", () => {
    const cfg: PricingConfig = { ...hourly(), pricing_model: "fixed_package", hourly_rate: 0, per_session_rate: 100, billing_increment: 15, minimum_duration: 15, rate_configuration: { package_minutes: 15 } };
    expect(calculateGamingCharge(cfg, T0, at(3)).chargePaise).toBe(10000);
    expect(calculateGamingCharge(cfg, T0, at(15)).chargePaise).toBe(10000);
    const r = calculateGamingCharge(cfg, T0, at(20));
    expect(r.chargePaise).toBe(20000);
    expect(r.quantity).toBe(2);
  });
  it("fixed package: foosball ₹100 per 30 minutes with grace", () => {
    const cfg: PricingConfig = { ...hourly(), pricing_model: "fixed_package", per_session_rate: 100, rate_configuration: { package_minutes: 30, grace_minutes: 3 } };
    expect(calculateGamingCharge(cfg, T0, at(32)).chargePaise).toBe(10000);
    expect(calculateGamingCharge(cfg, T0, at(34)).chargePaise).toBe(20000);
  });
  it("per-round pricing charges per game played (minimum one)", () => {
    const cfg: PricingConfig = { ...hourly(), pricing_model: "per_round", per_session_rate: 50 };
    expect(calculateGamingCharge(cfg, T0, at(40), 3).chargePaise).toBe(15000);
    expect(calculateGamingCharge(cfg, T0, at(40), 0).chargePaise).toBe(5000);
  });
  it("custom base + overtime", () => {
    const cfg: PricingConfig = { ...hourly(), pricing_model: "custom", billing_increment: 15, rate_configuration: { base_minutes: 60, base_price: 250, overtime_hourly_rate: 200 } };
    expect(calculateGamingCharge(cfg, T0, at(20)).chargePaise).toBe(25000);
    expect(calculateGamingCharge(cfg, T0, at(80)).chargePaise).toBe(25000 + 10000); // 90 billed → 30 overtime
  });
});

describe("invoice totals", () => {
  const lines = [{ item_type: "product" as const, description: "Soft drink", quantity: 2, unitPricePaise: 4000, amountPaise: 8000 }];
  it("consolidates gaming + F&B", () => {
    const t = calculateInvoiceTotals({ gamingPaise: 45000, lines, discount: { type: "none" }, tax: { enabled: false, name: "GST", ratePercent: 0 }, totalRounding: "none" });
    expect(t).toMatchObject({ subtotalPaise: 53000, discountPaise: 0, taxPaise: 0, totalPaise: 53000 });
  });
  it("applies percentage discount then tax on the discounted amount", () => {
    const t = calculateInvoiceTotals({ gamingPaise: 45000, lines, discount: { type: "percent", value: 10 }, tax: { enabled: true, name: "GST", ratePercent: 18 }, totalRounding: "none" });
    expect(t.discountPaise).toBe(5300);
    expect(t.taxablePaise).toBe(47700);
    expect(t.taxPaise).toBe(8586);
    expect(t.totalPaise).toBe(56286);
    expect(t.totalPaise).toBe(t.subtotalPaise - t.discountPaise + t.taxPaise + t.roundingPaise);
  });
  it("caps fixed discounts at the subtotal", () => {
    expect(calculateDiscount(10000, { type: "amount", value: 500 })).toBe(10000);
  });
  it("rounds the total to the nearest rupee and records the adjustment", () => {
    const t = calculateInvoiceTotals({ gamingPaise: 45049, lines: [], discount: { type: "none" }, tax: { enabled: false, name: "GST", ratePercent: 0 }, totalRounding: "nearest_rupee" });
    expect(t.totalPaise).toBe(45000);
    expect(t.roundingPaise).toBe(-49);
  });
});
