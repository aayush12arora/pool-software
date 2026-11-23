"use client";
import Link from "next/link";
import { useState } from "react";
import { useApi } from "@/hooks/use-api";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { formatDuration } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/common/status-badge";
import { Pager } from "@/components/common/pager";
import { ErrorState, LoadingState } from "@/components/common/states";
import { useSession } from "@/components/layout/session-provider";

interface Row { id: string; customer_name: string; status: string; started_at: string; ended_at: string | null; billed_minutes: number | null; duration_minutes: number | null; gaming_charge: number | null; equipment: { name: string } | null; invoice: { id: string; invoice_number: string; total: number; status: string } | { id: string; invoice_number: string; total: number; status: string }[] | null }

export default function SessionsPage() {
  const { club } = useSession();
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const p = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) p.set("status", status);
  if (from) p.set("from", from);
  if (to) p.set("to", to);
  const { data, error, loading, refresh } = useApi<{ rows: Row[]; count: number }>(`/api/sessions?${p}`);
  return (
    <>
      <PageHeader title="Session history" description="All gaming sessions across every game category." />
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="grid gap-2 sm:grid-cols-3">
            <Select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}>
              <option value="">All statuses</option>
              {["active", "ended", "billed", "closed", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} />
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} />
          </div>
          {loading && !data ? <LoadingState /> : error && !data ? <ErrorState message={error} onRetry={refresh} /> : (
            <>
              <Table>
                <TableHeader><TableRow><TableHead>Started</TableHead><TableHead>Equipment</TableHead><TableHead>Customer</TableHead><TableHead>Played</TableHead><TableHead>Billed</TableHead><TableHead className="text-right">Game charge</TableHead><TableHead>Invoice</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                  {(data?.rows ?? []).map((s) => {
                    const inv = Array.isArray(s.invoice) ? s.invoice[0] : s.invoice;
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="whitespace-nowrap">{formatLocal(s.started_at, club.timezone, "dd MMM, hh:mm a")}</TableCell>
                        <TableCell>{s.equipment?.name}</TableCell>
                        <TableCell>{s.customer_name}</TableCell>
                        <TableCell>{s.duration_minutes !== null ? formatDuration(Number(s.duration_minutes)) : "—"}</TableCell>
                        <TableCell>{s.billed_minutes !== null ? formatDuration(s.billed_minutes) : "—"}</TableCell>
                        <TableCell className="text-right tabular">{s.gaming_charge !== null ? formatCurrency(s.gaming_charge) : "—"}</TableCell>
                        <TableCell>{inv ? <Link className="text-primary" href={`/billing/${inv.id}`}>{inv.invoice_number}</Link> : "—"}</TableCell>
                        <TableCell><StatusBadge status={s.status} /></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <Pager offset={offset} limit={limit} count={data?.count ?? 0} onChange={setOffset} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
