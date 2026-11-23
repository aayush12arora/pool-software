import { describe, expect, it } from "vitest";
import { allocateNet, customerStats, revenueSeries, revenueSummary, utilization, type ReportInvoice, type ReportPayment, type ReportSession } from "@/lib/reports/aggregate";
import { localRangeToUtc, localDate } from "@/lib/time";

const inv = (o: Partial<ReportInvoice>): ReportInvoice => ({
  id: Math.random().toString(), created_at: "2026-11-23T06:00:00Z", status: "paid", customer_id: "c1", customer_name: "Asha", equipment_id: "e1", equipment_name: "Pool Table 1", category_name: "Pool",
  gaming_charge: 450, fnb_charge: 150, subtotal: 600, discount_amount: 0, tax_amount: 0, total: 600, balance_due: 0, amount_credited: 0, ...o,
});

describe("revenue summary", () => {
  const invoices = [
    inv({}),
    inv({ equipment_id: "e2", equipment_name: "Snooker Table 1", category_name: "Snooker", gaming_charge: 400, fnb_charge: 0, subtotal: 400, total: 400, status: "credit", amount_credited: 100 }),
    inv({ status: "cancelled", total: 999, gaming_charge: 999, subtotal: 999, fnb_charge: 0 }),
  ];
  const payments: ReportPayment[] = [
    { created_at: "2026-11-23T07:00:00Z", kind: "invoice_payment", method: "cash", amount: 200 },
    { created_at: "2026-11-23T07:00:00Z", kind: "invoice_payment", method: "upi", amount: 400 },
    { created_at: "2026-11-23T07:00:00Z", kind: "invoice_payment", method: "card", amount: 300 },
    { created_at: "2026-11-23T07:00:00Z", kind: "invoice_payment", method: "credit", amount: 100 },
    { created_at: "2026-11-23T08:00:00Z", kind: "repayment", method: "cash", amount: 50 },
  ];
  const s = revenueSummary(invoices, payments);

  it("excludes cancelled invoices from billed revenue", () => {
    expect(s.billed_revenue).toBe(1000);
    expect(s.invoice_count).toBe(2);
    expect(s.average_bill_value).toBe(500);
  });
  it("never counts credit (udhaar) as collected money", () => {
    expect(s.collected).toEqual({ cash: 250, upi: 400, card: 300, total: 950 });
    expect(s.credit_issued).toBe(100);
    expect(s.repayments_received).toBe(50);
  });
  it("splits gaming revenue by game category and F&B separately", () => {
    expect(s.by_category).toEqual([{ category: "Pool", revenue: 450 }, { category: "Snooker", revenue: 400 }]);
    expect(s.fnb_revenue).toBe(150);
  });
});

describe("discount allocation", () => {
  it("spreads the discount proportionally between gaming and F&B", () => {
    expect(allocateNet({ gaming_charge: 450, fnb_charge: 150, subtotal: 600, discount_amount: 60 })).toEqual({ gamingPaise: 40500, fnbPaise: 13500 });
  });
});

describe("time series and timezone bucketing", () => {
  it("buckets by club-local day (IST)", () => {
    // 20:00 UTC on 23 Nov = 01:30 IST on 24 Nov
    const series = revenueSeries([inv({ created_at: "2026-11-23T20:00:00Z" })], [], "day", "Asia/Kolkata");
    expect(series[0].period).toBe("2026-11-24");
    expect(localDate("2026-11-23T18:29:00Z", "Asia/Kolkata")).toBe("2026-11-23");
  });
  it("local date ranges convert to UTC bounds", () => {
    const { start, end } = localRangeToUtc("2026-11-23", "2026-11-23", "Asia/Kolkata");
    expect(start.toISOString()).toBe("2026-11-22T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-11-23T18:30:00.000Z");
  });
});

describe("utilisation & customer stats", () => {
  const sessions: ReportSession[] = [
    { id: "s1", equipment_id: "e1", equipment_name: "Pool Table 1", category_name: "Pool", customer_id: "c1", started_at: "2026-11-23T05:00:00Z", ended_at: "2026-11-23T06:00:00Z", duration_minutes: 60, status: "closed" },
    { id: "s2", equipment_id: "e1", equipment_name: "Pool Table 1", category_name: "Pool", customer_id: "c1", started_at: "2026-11-23T07:00:00Z", ended_at: "2026-11-23T07:30:00Z", duration_minutes: 30, status: "closed" },
    { id: "s3", equipment_id: "e2", equipment_name: "Air Hockey", category_name: "Air Hockey", customer_id: null, started_at: "2026-11-23T08:00:00Z", ended_at: "2026-11-23T08:15:00Z", duration_minutes: 15, status: "closed" },
    { id: "s4", equipment_id: "e2", equipment_name: "Air Hockey", category_name: "Air Hockey", customer_id: null, started_at: "2026-11-23T09:00:00Z", ended_at: "2026-11-23T09:15:00Z", duration_minutes: 15, status: "cancelled" },
  ];
  const range = { start: new Date("2026-11-22T18:30:00Z"), end: new Date("2026-11-23T18:30:00Z"), days: 1 };
  it("computes utilisation against operating hours", () => {
    const u = utilization(sessions, [{ id: "e1", name: "Pool Table 1", category_name: "Pool" }, { id: "e2", name: "Air Hockey", category_name: "Air Hockey" }], range, 10);
    expect(u.equipment[0]).toMatchObject({ sessions: 2, minutes_played: 90, utilization_percent: 15, average_session_minutes: 45 });
    expect(u.total_sessions).toBe(3);
    expect(u.most_popular_game).toBe("Pool");
  });
  it("visit frequency & top customers", () => {
    const c = customerStats([inv({}), inv({ total: 300 })], sessions);
    expect(c.unique_customers).toBe(1);
    expect(c.walk_in_sessions).toBe(1);
    expect(c.top_customers[0]).toMatchObject({ customer_id: "c1", total: 900, visits: 2 });
    expect(c.visit_frequency.find((f) => f.label === "2–3 visits")?.customers).toBe(1);
  });
});
