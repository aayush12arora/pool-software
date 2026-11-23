/**
 * Pure report aggregation over database rows (unit tested).
 * Terminology:
 *  - billed revenue  = invoice totals (excl. cancelled), what customers were charged
 *  - net revenue     = billed − tax (discount already deducted)
 *  - collected       = money actually received (cash/UPI/card payments incl.
 *                      udhaar repayments, minus reversals). Credit is NOT collected.
 */
import { fromPaise, toPaise } from "@/lib/billing/money";
import { localDate, monthKey, weekKey } from "@/lib/time";

export interface ReportInvoice {
  id: string;
  created_at: string;
  status: string;
  customer_id: string | null;
  customer_name: string;
  equipment_id: string | null;
  equipment_name: string | null;
  category_name: string | null;
  gaming_charge: number;
  fnb_charge: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total: number;
  balance_due: number;
  amount_credited: number;
}

export interface ReportPayment {
  created_at: string;
  kind: "invoice_payment" | "repayment" | "reversal";
  method: "cash" | "upi" | "card" | "credit";
  amount: number;
}

export interface ReportSession {
  id: string;
  equipment_id: string;
  equipment_name: string;
  category_name: string;
  customer_id: string | null;
  started_at: string;
  ended_at: string | null;
  duration_minutes: number | null;
  status: string;
}

export type GroupBy = "day" | "week" | "month";

const keyFn = (g: GroupBy) => (d: string) => (g === "day" ? d : g === "week" ? weekKey(d) : monthKey(d));

/** Split an invoice's net (post-discount, pre-tax) revenue into gaming and F&B. */
export function allocateNet(inv: Pick<ReportInvoice, "gaming_charge" | "fnb_charge" | "subtotal" | "discount_amount">) {
  const g = toPaise(inv.gaming_charge);
  const f = toPaise(inv.fnb_charge);
  const sub = g + f;
  const disc = toPaise(inv.discount_amount);
  if (sub === 0) return { gamingPaise: 0, fnbPaise: 0 };
  const gDisc = Math.round((disc * g) / sub);
  return { gamingPaise: g - gDisc, fnbPaise: f - (disc - gDisc) };
}

export function revenueSummary(invoices: ReportInvoice[], payments: ReportPayment[]) {
  const live = invoices.filter((i) => i.status !== "cancelled" && i.status !== "draft");
  let billed = 0, tax = 0, discount = 0, gaming = 0, fnb = 0, creditOutstandingFromPeriod = 0;
  const byCategory: Record<string, number> = {};
  const byEquipment: Record<string, { name: string; revenuePaise: number; invoices: number }> = {};
  for (const i of live) {
    billed += toPaise(i.total);
    tax += toPaise(i.tax_amount);
    discount += toPaise(i.discount_amount);
    const a = allocateNet(i);
    gaming += a.gamingPaise;
    fnb += a.fnbPaise;
    creditOutstandingFromPeriod += toPaise(i.amount_credited);
    if (i.category_name && a.gamingPaise) byCategory[i.category_name] = (byCategory[i.category_name] ?? 0) + a.gamingPaise;
    if (i.equipment_id) {
      const e = (byEquipment[i.equipment_id] ??= { name: i.equipment_name ?? "—", revenuePaise: 0, invoices: 0 });
      e.revenuePaise += a.gamingPaise;
      e.invoices += 1;
    }
  }
  const collected = { cash: 0, upi: 0, card: 0 };
  let creditIssued = 0, repayments = 0, reversals = 0;
  for (const p of payments) {
    const amt = toPaise(p.amount);
    if (p.method === "credit") {
      if (p.kind === "invoice_payment" || p.kind === "reversal") creditIssued += amt;
      continue;
    }
    collected[p.method] += amt;
    if (p.kind === "repayment") repayments += amt;
    if (p.kind === "reversal") reversals += amt;
  }
  const totalCollected = collected.cash + collected.upi + collected.card;
  return {
    invoice_count: live.length,
    billed_revenue: fromPaise(billed),
    net_revenue: fromPaise(billed - tax),
    tax_collected_on_bills: fromPaise(tax),
    discounts: fromPaise(discount),
    gaming_revenue: fromPaise(gaming),
    fnb_revenue: fromPaise(fnb),
    average_bill_value: live.length ? fromPaise(Math.round(billed / live.length)) : 0,
    collected: { cash: fromPaise(collected.cash), upi: fromPaise(collected.upi), card: fromPaise(collected.card), total: fromPaise(totalCollected) },
    credit_issued: fromPaise(creditIssued),
    repayments_received: fromPaise(repayments),
    reversals: fromPaise(reversals),
    unpaid_balance_on_period_invoices: fromPaise(live.reduce((s, i) => s + toPaise(i.balance_due), 0)),
    credit_on_period_invoices: fromPaise(creditOutstandingFromPeriod),
    by_category: Object.entries(byCategory).map(([category, p]) => ({ category, revenue: fromPaise(p) })).sort((a, b) => b.revenue - a.revenue),
    by_equipment: Object.entries(byEquipment).map(([id, e]) => ({ equipment_id: id, name: e.name, revenue: fromPaise(e.revenuePaise), invoices: e.invoices })).sort((a, b) => b.revenue - a.revenue),
  };
}

/** Time series: billed revenue per category + F&B, and collections per method. */
export function revenueSeries(invoices: ReportInvoice[], payments: ReportPayment[], groupBy: GroupBy, tz: string) {
  const key = keyFn(groupBy);
  const rows = new Map<string, { period: string; billed: number; gaming: number; fnb: number; categories: Record<string, number>; cash: number; upi: number; card: number; credit: number; invoices: number }>();
  const get = (k: string) => {
    let r = rows.get(k);
    if (!r) {
      r = { period: k, billed: 0, gaming: 0, fnb: 0, categories: {}, cash: 0, upi: 0, card: 0, credit: 0, invoices: 0 };
      rows.set(k, r);
    }
    return r;
  };
  for (const i of invoices) {
    if (i.status === "cancelled" || i.status === "draft") continue;
    const r = get(key(localDate(i.created_at, tz)));
    const a = allocateNet(i);
    r.billed += toPaise(i.total);
    r.gaming += a.gamingPaise;
    r.fnb += a.fnbPaise;
    r.invoices += 1;
    if (i.category_name && a.gamingPaise) r.categories[i.category_name] = (r.categories[i.category_name] ?? 0) + a.gamingPaise;
  }
  for (const p of payments) {
    const r = get(key(localDate(p.created_at, tz)));
    r[p.method] += toPaise(p.amount);
  }
  return [...rows.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((r) => ({
      period: r.period,
      invoices: r.invoices,
      billed: fromPaise(r.billed),
      gaming: fromPaise(r.gaming),
      fnb: fromPaise(r.fnb),
      categories: Object.fromEntries(Object.entries(r.categories).map(([k, v]) => [k, fromPaise(v)])),
      cash: fromPaise(r.cash),
      upi: fromPaise(r.upi),
      card: fromPaise(r.card),
      credit: fromPaise(r.credit),
    }));
}

function sessionMinutes(s: ReportSession, rangeStart: Date, rangeEnd: Date, now: Date): number {
  const start = Math.max(new Date(s.started_at).getTime(), rangeStart.getTime());
  const end = Math.min(new Date(s.ended_at ?? now).getTime(), rangeEnd.getTime());
  return Math.max(0, (end - start) / 60000);
}

/** Equipment utilisation = played minutes / available minutes (operating hours × days). */
export function utilization(
  sessions: ReportSession[],
  equipment: { id: string; name: string; category_name: string }[],
  range: { start: Date; end: Date; days: number },
  operatingHoursPerDay: number,
  now = new Date(),
) {
  const available = range.days * operatingHoursPerDay * 60;
  const valid = sessions.filter((s) => s.status !== "cancelled");
  const perEquipment = equipment.map((e) => {
    const mine = valid.filter((s) => s.equipment_id === e.id);
    const minutes = mine.reduce((sum, s) => sum + sessionMinutes(s, range.start, range.end, now), 0);
    return {
      equipment_id: e.id,
      name: e.name,
      category: e.category_name,
      sessions: mine.length,
      minutes_played: Math.round(minutes),
      utilization_percent: available > 0 ? Math.min(100, Math.round((minutes / available) * 1000) / 10) : 0,
      average_session_minutes: mine.length ? Math.round(minutes / mine.length) : 0,
    };
  });
  const byCategory: Record<string, { sessions: number; minutes: number }> = {};
  for (const s of valid) {
    const c = (byCategory[s.category_name] ??= { sessions: 0, minutes: 0 });
    c.sessions += 1;
    c.minutes += sessionMinutes(s, range.start, range.end, now);
  }
  const categories = Object.entries(byCategory)
    .map(([category, v]) => ({ category, sessions: v.sessions, minutes: Math.round(v.minutes), average_minutes: v.sessions ? Math.round(v.minutes / v.sessions) : 0 }))
    .sort((a, b) => b.sessions - a.sessions);
  const totalMinutes = valid.reduce((s, x) => s + sessionMinutes(x, range.start, range.end, now), 0);
  return {
    equipment: perEquipment,
    categories,
    most_popular_game: categories[0]?.category ?? null,
    total_sessions: valid.length,
    average_session_minutes: valid.length ? Math.round(totalMinutes / valid.length) : 0,
    duration_buckets: durationBuckets(valid, range, now),
  };
}

function durationBuckets(sessions: ReportSession[], range: { start: Date; end: Date }, now: Date) {
  const buckets = [
    { label: "< 30 min", max: 30, count: 0 },
    { label: "30–60 min", max: 60, count: 0 },
    { label: "1–2 hours", max: 120, count: 0 },
    { label: "2–3 hours", max: 180, count: 0 },
    { label: "3+ hours", max: Infinity, count: 0 },
  ];
  for (const s of sessions) {
    const m = s.duration_minutes ?? sessionMinutes(s, range.start, range.end, now);
    buckets.find((b) => m < b.max)!.count += 1;
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

export function customerStats(invoices: ReportInvoice[], sessions: ReportSession[]) {
  const visits: Record<string, number> = {};
  for (const s of sessions) if (s.customer_id && s.status !== "cancelled") visits[s.customer_id] = (visits[s.customer_id] ?? 0) + 1;
  const spend: Record<string, { name: string; totalPaise: number; invoices: number }> = {};
  for (const i of invoices) {
    if (!i.customer_id || i.status === "cancelled") continue;
    const c = (spend[i.customer_id] ??= { name: i.customer_name, totalPaise: 0, invoices: 0 });
    c.totalPaise += toPaise(i.total);
    c.invoices += 1;
  }
  const freq = [
    { label: "1 visit", min: 1, max: 1, customers: 0 },
    { label: "2–3 visits", min: 2, max: 3, customers: 0 },
    { label: "4–9 visits", min: 4, max: 9, customers: 0 },
    { label: "10+ visits", min: 10, max: Infinity, customers: 0 },
  ];
  for (const n of Object.values(visits)) freq.find((f) => n >= f.min && n <= f.max)!.customers += 1;
  const top = Object.entries(spend)
    .map(([id, v]) => ({ customer_id: id, name: v.name, total: fromPaise(v.totalPaise), invoices: v.invoices, visits: visits[id] ?? 0 }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);
  return {
    unique_customers: Object.keys(visits).length,
    walk_in_sessions: sessions.filter((s) => !s.customer_id && s.status !== "cancelled").length,
    visit_frequency: freq.map(({ label, customers }) => ({ label, customers })),
    top_customers: top,
  };
}
