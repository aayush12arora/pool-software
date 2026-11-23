import "server-only";
import { differenceInCalendarDays } from "date-fns";
import { localRangeToUtc } from "@/lib/time";
import { customerStats, revenueSeries, revenueSummary, utilization, type GroupBy, type ReportInvoice, type ReportPayment, type ReportSession } from "@/lib/reports/aggregate";
import { db, num, unwrap } from "./db";
import { getSettings } from "./settings.service";
import { listEquipment } from "./equipment.service";
import { outstandingSummary } from "./ledger.service";

const PAGE = 1000;

/** Fetch all rows of a range query in pages (PostgREST caps responses). */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await build(from, from + PAGE - 1);
    const rows = unwrap(res as { data: T[] | null; error: { message: string } | null }) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

export async function loadReportData(fromDate: string, toDate: string) {
  const settings = await getSettings();
  const { start, end } = localRangeToUtc(fromDate, toDate, settings.timezone);
  const [invoices, payments, sessions, equipment] = await Promise.all([
    fetchAll<Record<string, unknown>>((a, b) =>
      db().from("invoices").select("id, created_at, status, customer_id, customer_name, equipment_id, equipment_name, category_name, gaming_charge, fnb_charge, subtotal, discount_amount, tax_amount, total, balance_due, amount_credited")
        .gte("created_at", start.toISOString()).lt("created_at", end.toISOString()).order("created_at").range(a, b)),
    fetchAll<Record<string, unknown>>((a, b) =>
      db().from("payments").select("created_at, kind, method, amount").gte("created_at", start.toISOString()).lt("created_at", end.toISOString()).order("created_at").range(a, b)),
    fetchAll<Record<string, unknown>>((a, b) =>
      db().from("gaming_sessions").select("id, equipment_id, customer_id, started_at, ended_at, duration_minutes, status, pricing_snapshot")
        .gte("started_at", start.toISOString()).lt("started_at", end.toISOString()).order("started_at").range(a, b)),
    listEquipment({ includeInactive: true }),
  ]);
  const inv: ReportInvoice[] = invoices.map((i) => ({
    ...(i as unknown as ReportInvoice),
    gaming_charge: num(i.gaming_charge), fnb_charge: num(i.fnb_charge), subtotal: num(i.subtotal), discount_amount: num(i.discount_amount),
    tax_amount: num(i.tax_amount), total: num(i.total), balance_due: num(i.balance_due), amount_credited: num(i.amount_credited),
  }));
  const pay: ReportPayment[] = payments.map((p) => ({ ...(p as unknown as ReportPayment), amount: num(p.amount) }));
  const eqMap = new Map(equipment.map((e) => [e.id, e]));
  const ses: ReportSession[] = sessions.map((s) => {
    const snap = (s.pricing_snapshot ?? {}) as { equipment_name?: string; category_name?: string };
    const e = eqMap.get(s.equipment_id as string);
    return {
      id: s.id as string,
      equipment_id: s.equipment_id as string,
      equipment_name: e?.name ?? snap.equipment_name ?? "—",
      category_name: e?.category?.name ?? snap.category_name ?? "Other",
      customer_id: (s.customer_id as string) ?? null,
      started_at: s.started_at as string,
      ended_at: (s.ended_at as string) ?? null,
      duration_minutes: s.duration_minutes === null ? null : num(s.duration_minutes),
      status: s.status as string,
    };
  });
  return { settings, start, end, invoices: inv, payments: pay, sessions: ses, equipment };
}

export async function buildReport(fromDate: string, toDate: string, groupBy: GroupBy) {
  const d = await loadReportData(fromDate, toDate);
  const days = differenceInCalendarDays(new Date(`${toDate}T00:00:00Z`), new Date(`${fromDate}T00:00:00Z`)) + 1;
  const outstanding = await outstandingSummary();
  return {
    range: { from: fromDate, to: toDate, days, timezone: d.settings.timezone },
    summary: revenueSummary(d.invoices, d.payments),
    series: revenueSeries(d.invoices, d.payments, groupBy, d.settings.timezone),
    utilization: utilization(
      d.sessions,
      d.equipment.map((e) => ({ id: e.id, name: e.name, category_name: e.category?.name ?? "Other" })),
      { start: d.start, end: d.end, days },
      d.settings.operating_hours_per_day,
    ),
    customers: customerStats(d.invoices, d.sessions),
    outstanding: { total: outstanding.total, customers: outstanding.count, top: outstanding.customers.slice(0, 10) },
  };
}
