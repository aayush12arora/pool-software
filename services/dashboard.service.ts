import "server-only";
import { localRangeToUtc, todayLocal } from "@/lib/time";
import { revenueSummary } from "@/lib/reports/aggregate";
import { db, num, unwrap } from "./db";
import { loadReportData } from "./report.service";
import { outstandingSummary, recentCreditTransactions } from "./ledger.service";
import { getSettings } from "./settings.service";

export async function getDashboard() {
  const settings = await getSettings();
  const today = todayLocal(settings.timezone);
  const { start } = localRangeToUtc(today, today, settings.timezone);
  const [data, outstanding, equipmentRes, activeRes, recentInvoices, recentPayments, recentCredit, newCustomersRes] = await Promise.all([
    loadReportData(today, today),
    outstandingSummary(),
    db().from("gaming_equipment").select("status"),
    db().from("gaming_sessions").select("id, equipment_id, customer_name, started_at, status, pricing_snapshot, equipment:gaming_equipment(name)").in("status", ["active", "ended"]).order("started_at"),
    db().from("invoices").select("id, invoice_number, customer_name, total, balance_due, status, created_at, equipment_name").order("created_at", { ascending: false }).limit(8),
    db().from("payments").select("id, kind, method, amount, created_at, invoice:invoices(invoice_number), customer:customers(full_name)").order("created_at", { ascending: false }).limit(8),
    recentCreditTransactions(8),
    db().from("customers").select("id", { count: "exact", head: true }).gte("created_at", start.toISOString()),
  ]);
  const summary = revenueSummary(data.invoices, data.payments);
  const statuses = (unwrap(equipmentRes) as { status: string }[]).map((e) => e.status);
  const count = (s: string) => statuses.filter((x) => x === s).length;

  const todaysCustomerIds = new Set(data.sessions.filter((s) => s.customer_id && s.status !== "cancelled").map((s) => s.customer_id as string));
  const newToday = newCustomersRes.count ?? 0;
  let returning = 0;
  if (todaysCustomerIds.size) {
    const rows = unwrap(await db().from("customers").select("id, created_at").in("id", [...todaysCustomerIds])) as { id: string; created_at: string }[];
    returning = rows.filter((r) => new Date(r.created_at) < start).length;
  }

  return {
    date: today,
    revenue: {
      today_billed: summary.billed_revenue,
      gaming: summary.gaming_revenue,
      fnb: summary.fnb_revenue,
      cash: summary.collected.cash,
      upi: summary.collected.upi,
      card: summary.collected.card,
      collected: summary.collected.total,
      credit_issued: summary.credit_issued,
      outstanding_dues: outstanding.total,
      by_category: summary.by_category,
    },
    equipment: {
      total: statuses.length,
      available: count("available"),
      occupied: count("occupied"),
      payment_pending: count("payment_pending"),
      maintenance: count("maintenance"),
      reserved: count("reserved"),
      disabled: count("disabled"),
    },
    sessions_today: data.sessions.filter((s) => s.status !== "cancelled").length,
    customers: {
      total_today: todaysCustomerIds.size + data.sessions.filter((s) => !s.customer_id && s.status !== "cancelled").length,
      registered_today: todaysCustomerIds.size,
      returning,
      new: newToday,
    },
    active_sessions: unwrap(activeRes),
    recent_invoices: (unwrap(recentInvoices) as Record<string, unknown>[]).map((i) => ({ ...i, total: num(i.total), balance_due: num(i.balance_due) })),
    recent_payments: (unwrap(recentPayments) as Record<string, unknown>[]).map((p) => ({ ...p, amount: num(p.amount) })),
    recent_credit: (recentCredit as Record<string, unknown>[]).map((c) => ({ ...c, debit: num(c.debit), credit: num(c.credit), balance_after: num(c.balance_after) })),
  };
}
