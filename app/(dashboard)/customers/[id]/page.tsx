"use client";
import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeft, HandCoins, Pencil, Scale } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { formatDuration, titleCase } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { ErrorState, LoadingState } from "@/components/common/states";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { RepaymentDialog } from "@/components/customers/repayment-dialog";
import { AdjustmentDialog } from "@/components/customers/adjustment-dialog";
import { useCan, useSession } from "@/components/layout/session-provider";

interface Profile {
  customer: { id: string; full_name: string; mobile: string | null; notes: string | null; created_at: string };
  stats: { games_played: number; total_spending: number; total_paid: number; outstanding: number; fnb_spending: number };
  sessions: { id: string; status: string; started_at: string; ended_at: string | null; billed_minutes: number | null; gaming_charge: number | null; pricing_snapshot: { equipment_name?: string; category_name?: string } }[];
  invoices: { id: string; invoice_number: string; total: number; balance_due: number; status: string; created_at: string; equipment_name: string | null }[];
  ledger: { id: string; entry_type: string; debit: number; credit: number; balance_after: number; description: string; created_at: string; staff: { full_name: string } | null }[];
  payments: { id: string; kind: string; method: string; amount: number; reference: string | null; created_at: string }[];
  fnb_items: { description: string; quantity: number; amount: number; created_at: string }[];
}

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { club } = useSession();
  const canEdit = useCan("customers.edit");
  const canRepay = useCan("ledger.repayment");
  const canAdjust = useCan("ledger.adjust");
  const { data, error, loading, refresh } = useApi<Profile>(`/api/customers/${id}`);
  useRealtimeRefresh(["customer_ledger", "payments", "invoices"], refresh, 800);
  const [edit, setEdit] = useState(false);
  const [repay, setRepay] = useState(false);
  const [adjust, setAdjust] = useState(false);
  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  if (!data) return null;
  const tz = club.timezone;
  const c = data.customer;

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2"><Link href="/customers"><ArrowLeft /> Customers</Link></Button>
      <PageHeader
        title={c.full_name}
        description={`${c.mobile ?? "No mobile"} · Registered ${formatLocal(c.created_at, tz, "dd MMM yyyy")}${c.notes ? ` · ${c.notes}` : ""}`}
        actions={
          <>
            {canRepay && data.stats.outstanding > 0 && <Button onClick={() => setRepay(true)}><HandCoins /> Record repayment</Button>}
            {canAdjust && <Button variant="outline" onClick={() => setAdjust(true)}><Scale /> Adjustment</Button>}
            {canEdit && <Button variant="outline" onClick={() => setEdit(true)}><Pencil /> Edit</Button>}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Games played" value={data.stats.games_played} />
        <StatCard label="Total billed" value={formatCurrency(data.stats.total_spending)} />
        <StatCard label="Total paid" value={formatCurrency(data.stats.total_paid)} />
        <StatCard label="F&B spend" value={formatCurrency(data.stats.fnb_spending)} />
        <StatCard label="Outstanding" value={formatCurrency(data.stats.outstanding)} accent="text-amber-400" className={data.stats.outstanding > 0 ? "ring-1 ring-amber-500/40" : ""} />
      </div>

      <Tabs defaultValue="ledger" className="mt-6">
        <TabsList>
          <TabsTrigger value="ledger">Udhaar ledger</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="games">Games</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="fnb">F&B</TabsTrigger>
        </TabsList>
        <TabsContent value="ledger">
          <Card><CardContent className="pt-4">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Description</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>By</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.ledger.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No credit history.</TableCell></TableRow>}
                {data.ledger.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">{formatLocal(l.created_at, tz, "dd MMM yy, hh:mm a")}</TableCell>
                    <TableCell>{titleCase(l.entry_type)}</TableCell>
                    <TableCell className="max-w-xs truncate">{l.description}</TableCell>
                    <TableCell className="text-right tabular text-amber-300">{Number(l.debit) > 0 ? formatCurrency(l.debit) : ""}</TableCell>
                    <TableCell className="text-right tabular text-emerald-400">{Number(l.credit) > 0 ? formatCurrency(l.credit) : ""}</TableCell>
                    <TableCell className="text-right font-semibold tabular">{formatCurrency(l.balance_after)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{l.staff?.full_name ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="invoices">
          <Card><CardContent className="pt-4">
            <Table>
              <TableHeader><TableRow><TableHead>Invoice</TableHead><TableHead>Date</TableHead><TableHead>For</TableHead><TableHead className="text-right">Total</TableHead><TableHead className="text-right">Due</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.invoices.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell><Link className="text-primary" href={`/billing/${i.id}`}>{i.invoice_number}</Link></TableCell>
                    <TableCell>{formatLocal(i.created_at, tz, "dd MMM yy")}</TableCell>
                    <TableCell>{i.equipment_name ?? "Counter sale"}</TableCell>
                    <TableCell className="text-right tabular">{formatCurrency(i.total)}</TableCell>
                    <TableCell className="text-right tabular">{formatCurrency(i.balance_due)}</TableCell>
                    <TableCell><StatusBadge status={i.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="games">
          <Card><CardContent className="pt-4">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Equipment</TableHead><TableHead>Duration</TableHead><TableHead className="text-right">Charge</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.sessions.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>{formatLocal(s.started_at, tz, "dd MMM yy, hh:mm a")}</TableCell>
                    <TableCell>{s.pricing_snapshot?.equipment_name} <span className="text-xs text-muted-foreground">{s.pricing_snapshot?.category_name}</span></TableCell>
                    <TableCell>{s.billed_minutes !== null ? formatDuration(s.billed_minutes) : "—"}</TableCell>
                    <TableCell className="text-right tabular">{s.gaming_charge !== null ? formatCurrency(s.gaming_charge) : "—"}</TableCell>
                    <TableCell><StatusBadge status={s.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="payments">
          <Card><CardContent className="pt-4">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Kind</TableHead><TableHead>Method</TableHead><TableHead>Reference</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatLocal(p.created_at, tz, "dd MMM yy, hh:mm a")}</TableCell>
                    <TableCell>{titleCase(p.kind)}</TableCell>
                    <TableCell>{titleCase(p.method)}</TableCell>
                    <TableCell>{p.reference ?? "—"}</TableCell>
                    <TableCell className="text-right tabular">{formatCurrency(p.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
        <TabsContent value="fnb">
          <Card><CardContent className="pt-4">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Item</TableHead><TableHead>Qty</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.fnb_items.map((f, i) => (
                  <TableRow key={i}><TableCell>{formatLocal(f.created_at, tz, "dd MMM yy")}</TableCell><TableCell>{f.description}</TableCell><TableCell>{f.quantity}</TableCell><TableCell className="text-right tabular">{formatCurrency(f.amount)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        </TabsContent>
      </Tabs>
      <CustomerFormDialog open={edit} onClose={() => setEdit(false)} customer={c} onSaved={() => refresh()} />
      <RepaymentDialog open={repay} onClose={() => setRepay(false)} customer={c} balance={data.stats.outstanding} onDone={refresh} />
      <AdjustmentDialog open={adjust} onClose={() => setAdjust(false)} customerId={c.id} onDone={refresh} />
    </>
  );
}
