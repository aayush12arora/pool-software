"use client";
import Link from "next/link";
import { useState } from "react";
import { HandCoins } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatCard } from "@/components/common/stat-card";
import { ErrorState, LoadingState } from "@/components/common/states";
import { RepaymentDialog } from "@/components/customers/repayment-dialog";
import { useCan, useSession } from "@/components/layout/session-provider";

interface Out { customers: { customer_id: string; full_name: string; mobile: string | null; balance: number; last_entry_at: string }[]; total: number; count: number }

export default function DuesPage() {
  const { club } = useSession();
  const canRepay = useCan("ledger.repayment");
  const { data, error, loading, refresh } = useApi<Out>("/api/ledger/outstanding");
  useRealtimeRefresh(["customer_ledger"], refresh, 800);
  const [q, setQ] = useState("");
  const [repayFor, setRepayFor] = useState<Out["customers"][number] | null>(null);
  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  const rows = (data?.customers ?? []).filter((c) => !q || c.full_name.toLowerCase().includes(q.toLowerCase()) || c.mobile?.includes(q));
  return (
    <>
      <PageHeader title="Udhaar / outstanding dues" description="Customer-wise balances, calculated from ledger transactions." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <StatCard label="Total outstanding" value={formatCurrency(data?.total ?? 0)} accent="text-amber-400" />
        <StatCard label="Customers with dues" value={data?.count ?? 0} />
      </div>
      <Card>
        <CardContent className="space-y-4 pt-5">
          <Input placeholder="Search by name or mobile" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
          <Table>
            <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Mobile</TableHead><TableHead>Last activity</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No outstanding dues 🎉</TableCell></TableRow>}
              {rows.map((c) => (
                <TableRow key={c.customer_id}>
                  <TableCell><Link href={`/customers/${c.customer_id}`} className="font-medium text-primary">{c.full_name}</Link></TableCell>
                  <TableCell>{c.mobile ?? "—"}</TableCell>
                  <TableCell>{formatLocal(c.last_entry_at, club.timezone, "dd MMM yy")}</TableCell>
                  <TableCell className="text-right font-semibold tabular text-amber-300">{formatCurrency(c.balance)}</TableCell>
                  <TableCell className="text-right">{canRepay && <Button size="sm" variant="secondary" onClick={() => setRepayFor(c)}><HandCoins /> Repay</Button>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {repayFor && <RepaymentDialog open={!!repayFor} onClose={() => setRepayFor(null)} customer={{ id: repayFor.customer_id, full_name: repayFor.full_name }} balance={repayFor.balance} onDone={refresh} />}
    </>
  );
}
