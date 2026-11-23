import { z } from "zod";
import { apiHandler, parseQuery } from "@/lib/api/handler";
import { AppError } from "@/lib/api/errors";
import { buildReport, loadReportData } from "@/services/report.service";
import { formatLocal } from "@/lib/time";
import { toCsv } from "@/lib/utils";

const schema = z.object({
  type: z.enum(["revenue", "invoices", "payments", "utilization", "customers", "outstanding"]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_by: z.enum(["day", "week", "month"]).default("day"),
});

export const GET = apiHandler({ permission: "reports.view" }, async ({ req }) => {
  const q = parseQuery(req, schema);
  if (q.from > q.to) throw new AppError("'from' must be before 'to'", 422);
  let csv = "";
  if (q.type === "invoices" || q.type === "payments") {
    const d = await loadReportData(q.from, q.to);
    const tz = d.settings.timezone;
    csv = q.type === "invoices"
      ? toCsv(
          ["Date", "Customer", "Equipment", "Category", "Gaming", "F&B", "Discount", "Tax", "Total", "Balance due", "Credited", "Status"],
          d.invoices.map((i) => [formatLocal(i.created_at, tz), i.customer_name, i.equipment_name ?? "Counter sale", i.category_name ?? "F&B", i.gaming_charge, i.fnb_charge, i.discount_amount, i.tax_amount, i.total, i.balance_due, i.amount_credited, i.status]),
        )
      : toCsv(["Date", "Kind", "Method", "Amount"], d.payments.map((p) => [formatLocal(p.created_at, tz), p.kind, p.method, p.amount]));
  } else {
    const r = await buildReport(q.from, q.to, q.group_by);
    if (q.type === "revenue") {
      const cats = [...new Set(r.series.flatMap((s) => Object.keys(s.categories)))].sort();
      csv = toCsv(
        ["Period", "Invoices", "Billed", "Gaming (net)", ...cats, "F&B (net)", "Cash", "UPI", "Card", "Credit issued"],
        r.series.map((s) => [s.period, s.invoices, s.billed, s.gaming, ...cats.map((c) => s.categories[c] ?? 0), s.fnb, s.cash, s.upi, s.card, s.credit]),
      );
    } else if (q.type === "utilization") {
      csv = toCsv(["Equipment", "Category", "Sessions", "Minutes played", "Utilization %", "Avg session (min)"],
        r.utilization.equipment.map((e) => [e.name, e.category, e.sessions, e.minutes_played, e.utilization_percent, e.average_session_minutes]));
    } else if (q.type === "customers") {
      csv = toCsv(["Customer", "Billed total", "Invoices", "Visits"], r.customers.top_customers.map((c) => [c.name, c.total, c.invoices, c.visits]));
    } else {
      csv = toCsv(["Customer", "Mobile", "Outstanding"], r.outstanding.top.map((c) => [c.full_name, c.mobile, c.balance]));
    }
  }
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${q.type}-${q.from}-to-${q.to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
});
