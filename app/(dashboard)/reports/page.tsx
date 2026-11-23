"use client";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { format, startOfMonth, subDays, subMonths, endOfMonth } from "date-fns";
import { useApi } from "@/hooks/use-api";
import { formatCurrency } from "@/lib/billing/money";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatCard } from "@/components/common/stat-card";
import { ErrorState, LoadingState } from "@/components/common/states";
import { formatDuration } from "@/lib/utils";

interface Report {
  range: { from: string; to: string; days: number };
  summary: {
    invoice_count: number; billed_revenue: number; net_revenue: number; tax_collected_on_bills: number; discounts: number; gaming_revenue: number; fnb_revenue: number; average_bill_value: number;
    collected: { cash: number; upi: number; card: number; total: number }; credit_issued: number; repayments_received: number; reversals: number; unpaid_balance_on_period_invoices: number;
    by_category: { category: string; revenue: number }[]; by_equipment: { equipment_id: string; name: string; revenue: number; invoices: number }[];
  };
  series: { period: string; invoices: number; billed: number; gaming: number; fnb: number; categories: Record<string, number>; cash: number; upi: number; card: number; credit: number }[];
  utilization: { equipment: { equipment_id: string; name: string; category: string; sessions: number; minutes_played: number; utilization_percent: number; average_session_minutes: number }[]; categories: { category: string; sessions: number; minutes: number; average_minutes: number }[]; most_popular_game: string | null; total_sessions: number; average_session_minutes: number; duration_buckets: { label: string; count: number }[] };
  customers: { unique_customers: number; walk_in_sessions: number; visit_frequency: { label: string; customers: number }[]; top_customers: { customer_id: string; name: string; total: number; invoices: number; visits: number }[] };
  outstanding: { total: number; customers: number; top: { customer_id: string; full_name: string; mobile: string | null; balance: number }[] };
}

const d = (x: Date) => format(x, "yyyy-MM-dd");

function Bar({ value, max, className = "bg-primary" }: { value: number; max: number; className?: string }) {
  return <div className="h-1.5 w-full rounded-full bg-muted"><div className={`h-1.5 rounded-full ${className}`} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}

export default function ReportsPage() {
  const today = new Date();
  const [from, setFrom] = useState(d(subDays(today, 6)));
  const [to, setTo] = useState(d(today));
  const [groupBy, setGroupBy] = useState<"day" | "week" | "month">("day");
  const { data, error, loading, refresh } = useApi<Report>(`/api/reports/revenue?from=${from}&to=${to}&group_by=${groupBy}`);
  const presets: [string, () => void][] = [
    ["Today", () => { setFrom(d(today)); setTo(d(today)); setGroupBy("day"); }],
    ["Last 7 days", () => { setFrom(d(subDays(today, 6))); setTo(d(today)); setGroupBy("day"); }],
    ["This month", () => { setFrom(d(startOfMonth(today))); setTo(d(today)); setGroupBy("day"); }],
    ["Last month", () => { const m = subMonths(today, 1); setFrom(d(startOfMonth(m))); setTo(d(endOfMonth(m))); setGroupBy("week"); }],
    ["Last 12 months", () => { setFrom(d(startOfMonth(subMonths(today, 11)))); setTo(d(today)); setGroupBy("month"); }],
  ];
  const cats = useMemo(() => [...new Set((data?.series ?? []).flatMap((s) => Object.keys(s.categories)))].sort(), [data]);
  const exp = (type: string) => `/api/reports/export?type=${type}&from=${from}&to=${to}&group_by=${groupBy}`;
  const s = data?.summary;
  const maxCat = Math.max(1, ...(s?.by_category.map((c) => c.revenue) ?? [0]), s?.fnb_revenue ?? 0);

  return (
    <>
      <PageHeader title="Reports" description="Billed revenue vs money actually collected — credit is never counted as collected." />
      <Card className="mb-6"><CardContent className="flex flex-wrap items-end gap-3 pt-5">
        <div className="flex flex-wrap gap-1">{presets.map(([l, f]) => <Button key={l} size="sm" variant="outline" onClick={f}>{l}</Button>)}</div>
        <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
        <Select className="w-32" value={groupBy} onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></Select>
      </CardContent></Card>

      {loading && !data ? <LoadingState /> : error && !data ? <ErrorState message={error} onRetry={refresh} /> : data && s && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Billed revenue" value={formatCurrency(s.billed_revenue)} hint={`${s.invoice_count} invoices · avg ${formatCurrency(s.average_bill_value)}`} />
            <StatCard label="Collected" value={formatCurrency(s.collected.total)} hint={`Incl. ${formatCurrency(s.repayments_received)} repayments`} />
            <StatCard label="Credit issued" value={formatCurrency(s.credit_issued)} accent="text-violet-400" />
            <StatCard label="Outstanding (all time)" value={formatCurrency(data.outstanding.total)} accent="text-amber-400" hint={`${data.outstanding.customers} customers`} />
            <StatCard label="Cash" value={formatCurrency(s.collected.cash)} />
            <StatCard label="UPI" value={formatCurrency(s.collected.upi)} />
            <StatCard label="Card" value={formatCurrency(s.collected.card)} />
            <StatCard label="Discounts / Tax" value={`${formatCurrency(s.discounts)} / ${formatCurrency(s.tax_collected_on_bills)}`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Revenue by game</CardTitle><Button variant="ghost" size="sm" asChild><a href={exp("revenue")}><Download /> CSV</a></Button></CardHeader>
              <CardContent className="space-y-3">
                {s.by_category.map((c) => (
                  <div key={c.category}><div className="mb-1 flex justify-between text-sm"><span>{c.category}</span><span className="tabular">{formatCurrency(c.revenue)}</span></div><Bar value={c.revenue} max={maxCat} /></div>
                ))}
                <div><div className="mb-1 flex justify-between text-sm"><span>Food & beverages</span><span className="tabular">{formatCurrency(s.fnb_revenue)}</span></div><Bar value={s.fnb_revenue} max={maxCat} className="bg-amber-400" /></div>
                <p className="text-xs text-muted-foreground">Net of discounts, excluding tax. Gaming total {formatCurrency(s.gaming_revenue)}.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Revenue per equipment</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <TableHeader><TableRow><TableHead>Equipment</TableHead><TableHead className="text-right">Bills</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow></TableHeader>
                  <TableBody>{s.by_equipment.map((e) => <TableRow key={e.equipment_id}><TableCell>{e.name}</TableCell><TableCell className="text-right">{e.invoices}</TableCell><TableCell className="text-right tabular">{formatCurrency(e.revenue)}</TableCell></TableRow>)}</TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">{groupBy === "day" ? "Daily" : groupBy === "week" ? "Weekly" : "Monthly"} revenue</CardTitle>
              <div className="flex gap-1"><Button variant="ghost" size="sm" asChild><a href={exp("invoices")}><Download /> Invoices CSV</a></Button><Button variant="ghost" size="sm" asChild><a href={exp("payments")}><Download /> Payments CSV</a></Button></div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow><TableHead>Period</TableHead><TableHead className="text-right">Billed</TableHead>{cats.map((c) => <TableHead key={c} className="text-right">{c}</TableHead>)}<TableHead className="text-right">F&B</TableHead><TableHead className="text-right">Cash</TableHead><TableHead className="text-right">UPI</TableHead><TableHead className="text-right">Card</TableHead><TableHead className="text-right">Credit</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.series.length === 0 && <TableRow><TableCell colSpan={7 + cats.length} className="py-6 text-center text-muted-foreground">No activity in this range.</TableCell></TableRow>}
                  {data.series.map((r) => (
                    <TableRow key={r.period}>
                      <TableCell className="whitespace-nowrap">{r.period}</TableCell>
                      <TableCell className="text-right font-medium tabular">{formatCurrency(r.billed)}</TableCell>
                      {cats.map((c) => <TableCell key={c} className="text-right tabular">{formatCurrency(r.categories[c] ?? 0)}</TableCell>)}
                      <TableCell className="text-right tabular">{formatCurrency(r.fnb)}</TableCell>
                      <TableCell className="text-right tabular">{formatCurrency(r.cash)}</TableCell>
                      <TableCell className="text-right tabular">{formatCurrency(r.upi)}</TableCell>
                      <TableCell className="text-right tabular">{formatCurrency(r.card)}</TableCell>
                      <TableCell className="text-right tabular text-violet-300">{formatCurrency(r.credit)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Equipment utilisation</CardTitle><Button variant="ghost" size="sm" asChild><a href={exp("utilization")}><Download /> CSV</a></Button></CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm text-muted-foreground">{data.utilization.total_sessions} sessions · avg {formatDuration(data.utilization.average_session_minutes)} · most popular: <b className="text-foreground">{data.utilization.most_popular_game ?? "—"}</b></div>
                {data.utilization.equipment.map((e) => (
                  <div key={e.equipment_id}>
                    <div className="mb-1 flex justify-between text-sm"><span>{e.name} <span className="text-xs text-muted-foreground">· {e.sessions} sessions · avg {formatDuration(e.average_session_minutes)}</span></span><span className="tabular">{e.utilization_percent}%</span></div>
                    <Bar value={e.utilization_percent} max={100} className="bg-sky-400" />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Utilisation = minutes played ÷ (days × operating hours set in Settings).</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Sessions by game & duration</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <Table>
                  <TableHeader><TableRow><TableHead>Game</TableHead><TableHead className="text-right">Sessions</TableHead><TableHead className="text-right">Avg duration</TableHead></TableRow></TableHeader>
                  <TableBody>{data.utilization.categories.map((c) => <TableRow key={c.category}><TableCell>{c.category}</TableCell><TableCell className="text-right">{c.sessions}</TableCell><TableCell className="text-right">{formatDuration(c.average_minutes)}</TableCell></TableRow>)}</TableBody>
                </Table>
                <div className="space-y-2">
                  {data.utilization.duration_buckets.map((b) => (
                    <div key={b.label}><div className="mb-1 flex justify-between text-xs"><span>{b.label}</span><span>{b.count}</span></div><Bar value={b.count} max={Math.max(1, ...data.utilization.duration_buckets.map((x) => x.count))} className="bg-violet-400" /></div>
                  ))}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Top customers</CardTitle><Button variant="ghost" size="sm" asChild><a href={exp("customers")}><Download /> CSV</a></Button></CardHeader>
              <CardContent>
                <div className="mb-3 flex flex-wrap gap-2 text-xs">{data.customers.visit_frequency.map((f) => <span key={f.label} className="rounded-full bg-secondary px-2 py-1">{f.label}: <b>{f.customers}</b></span>)}<span className="rounded-full bg-secondary px-2 py-1">Walk-in sessions: <b>{data.customers.walk_in_sessions}</b></span></div>
                <Table>
                  <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Visits</TableHead><TableHead className="text-right">Billed</TableHead></TableRow></TableHeader>
                  <TableBody>{data.customers.top_customers.map((c) => <TableRow key={c.customer_id}><TableCell>{c.name}</TableCell><TableCell className="text-right">{c.visits}</TableCell><TableCell className="text-right tabular">{formatCurrency(c.total)}</TableCell></TableRow>)}</TableBody>
                </Table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Outstanding balances</CardTitle><Button variant="ghost" size="sm" asChild><a href={exp("outstanding")}><Download /> CSV</a></Button></CardHeader>
              <CardContent>
                <div className="mb-2 text-sm text-muted-foreground">Repayments received in range: <b className="text-foreground">{formatCurrency(s.repayments_received)}</b> · Unpaid on period invoices: <b className="text-foreground">{formatCurrency(s.unpaid_balance_on_period_invoices)}</b></div>
                <Table>
                  <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Due</TableHead></TableRow></TableHeader>
                  <TableBody>{data.outstanding.top.map((c) => <TableRow key={c.customer_id}><TableCell>{c.full_name} <span className="text-xs text-muted-foreground">{c.mobile}</span></TableCell><TableCell className="text-right tabular text-amber-300">{formatCurrency(c.balance)}</TableCell></TableRow>)}</TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
