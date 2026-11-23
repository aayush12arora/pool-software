"use client";
import Link from "next/link";
import { Activity, Banknote, CircleDollarSign, Coffee, CreditCard, LayoutGrid, Smartphone, Users, Wallet, Wrench } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { ErrorState, LoadingState } from "@/components/common/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/layout/session-provider";

interface Dash {
  date: string;
  revenue: { today_billed: number; gaming: number; fnb: number; cash: number; upi: number; card: number; collected: number; credit_issued: number; outstanding_dues: number; by_category: { category: string; revenue: number }[] };
  equipment: Record<"total" | "available" | "occupied" | "payment_pending" | "maintenance" | "reserved" | "disabled", number>;
  sessions_today: number;
  customers: { total_today: number; registered_today: number; returning: number; new: number };
  active_sessions: { id: string; customer_name: string; started_at: string; status: string; equipment: { name: string } | null }[];
  recent_invoices: { id: string; invoice_number: string; customer_name: string; total: number; balance_due: number; status: string; created_at: string; equipment_name: string | null }[];
  recent_payments: { id: string; kind: string; method: string; amount: number; created_at: string; invoice: { invoice_number: string } | null; customer: { full_name: string } | null }[];
  recent_credit: { id: string; entry_type: string; debit: number; credit: number; balance_after: number; created_at: string; description: string; customer: { full_name: string } | null }[];
}

const DEFAULT_CATEGORIES = ["Pool", "Snooker", "Air Hockey", "Foosball", "Table Tennis"];

export function DashboardView() {
  const { club } = useSession();
  const { data, error, loading, refresh } = useApi<Dash>("/api/dashboard", { refreshInterval: 60_000 });
  useRealtimeRefresh(["invoices", "payments", "gaming_sessions", "gaming_equipment", "customer_ledger"], refresh, 1000);
  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return null;
  const r = data.revenue;
  const cats = [...new Set([...DEFAULT_CATEGORIES, ...r.by_category.map((c) => c.category)])];
  const tz = club.timezone;

  return (
    <>
      <PageHeader title="Dashboard" description={`Today · ${data.date}`} actions={<Button asChild><Link href="/equipment"><LayoutGrid /> Live floor</Link></Button>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Billed today" value={formatCurrency(r.today_billed)} icon={CircleDollarSign} hint={`${data.sessions_today} session${data.sessions_today === 1 ? "" : "s"}`} />
        <StatCard label="Collected today" value={formatCurrency(r.collected)} icon={Wallet} hint="Cash + UPI + card" />
        <StatCard label="Credit given today" value={formatCurrency(r.credit_issued)} icon={Wallet} accent="text-violet-400" hint="Not counted as collected" />
        <StatCard label="Outstanding dues" value={formatCurrency(r.outstanding_dues)} icon={Wallet} accent="text-amber-400" hint="All customers" />
        <StatCard label="Cash" value={formatCurrency(r.cash)} icon={Banknote} />
        <StatCard label="UPI" value={formatCurrency(r.upi)} icon={Smartphone} />
        <StatCard label="Card" value={formatCurrency(r.card)} icon={CreditCard} />
        <StatCard label="Food & beverage" value={formatCurrency(r.fnb)} icon={Coffee} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Revenue by game today</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {cats.map((c) => {
                const v = r.by_category.find((x) => x.category === c)?.revenue ?? 0;
                const max = Math.max(1, ...r.by_category.map((x) => x.revenue), r.fnb);
                return (
                  <div key={c} className="rounded-lg border bg-background/40 p-3">
                    <div className="text-xs text-muted-foreground">{c}</div>
                    <div className="mt-1 font-semibold tabular">{formatCurrency(v)}</div>
                    <div className="mt-2 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(v / max) * 100}%` }} /></div>
                  </div>
                );
              })}
              <div className="rounded-lg border bg-background/40 p-3">
                <div className="text-xs text-muted-foreground">Food & beverages</div>
                <div className="mt-1 font-semibold tabular">{formatCurrency(r.fnb)}</div>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Net billed revenue after discounts, before tax.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Equipment</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <StatCard label="Total" value={data.equipment.total} icon={LayoutGrid} />
            <StatCard label="Available" value={data.equipment.available} icon={Activity} />
            <StatCard label="Occupied" value={data.equipment.occupied} icon={Activity} accent="text-amber-400" />
            <StatCard label="Payment pending" value={data.equipment.payment_pending} icon={CircleDollarSign} accent="text-sky-400" />
            <StatCard label="Maintenance" value={data.equipment.maintenance} icon={Wrench} accent="text-red-400" />
            <StatCard label="Customers today" value={data.customers.total_today} icon={Users} hint={`${data.customers.returning} returning · ${data.customers.new} new`} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Current sessions</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {data.active_sessions.length === 0 && <p className="text-sm text-muted-foreground">No games running.</p>}
            {data.active_sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                <div><div className="font-medium">{s.equipment?.name}</div><div className="text-xs text-muted-foreground">{s.customer_name} · since {formatLocal(s.started_at, tz, "hh:mm a")}</div></div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Recent bills</CardTitle><Link href="/invoices" className="text-xs text-primary">View all</Link></CardHeader>
          <CardContent className="space-y-2">
            {data.recent_invoices.length === 0 && <p className="text-sm text-muted-foreground">No invoices yet.</p>}
            {data.recent_invoices.map((i) => (
              <Link key={i.id} href={`/billing/${i.id}`} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-accent">
                <div><div className="font-medium">{i.invoice_number} · {i.customer_name}</div><div className="text-xs text-muted-foreground">{i.equipment_name ?? "Counter sale"} · {formatLocal(i.created_at, tz, "dd MMM hh:mm a")}</div></div>
                <div className="text-right"><div className="font-semibold tabular">{formatCurrency(i.total)}</div><StatusBadge status={i.status} /></div>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Recent payments</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {data.recent_payments.length === 0 && <p className="text-sm text-muted-foreground">No payments yet.</p>}
            {data.recent_payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                <div><div className="font-medium">{titleCase(p.method)} · {titleCase(p.kind)}</div><div className="text-xs text-muted-foreground">{p.invoice?.invoice_number ?? p.customer?.full_name ?? ""} · {formatLocal(p.created_at, tz, "dd MMM hh:mm a")}</div></div>
                <span className={`font-semibold tabular ${p.amount < 0 ? "text-red-400" : ""}`}>{formatCurrency(p.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Recent udhaar activity</CardTitle><Link href="/dues" className="text-xs text-primary">Dues</Link></CardHeader>
          <CardContent className="space-y-2">
            {data.recent_credit.length === 0 && <p className="text-sm text-muted-foreground">No credit transactions.</p>}
            {data.recent_credit.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                <div className="min-w-0"><div className="truncate font-medium">{c.customer?.full_name} · {titleCase(c.entry_type)}</div><div className="truncate text-xs text-muted-foreground">{c.description}</div></div>
                <span className={`shrink-0 font-semibold tabular ${c.debit > 0 ? "text-amber-400" : "text-emerald-400"}`}>{c.debit > 0 ? `+${formatCurrency(c.debit)}` : `-${formatCurrency(c.credit)}`}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
