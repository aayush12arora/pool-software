"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DataTable } from "@/components/common/data-table";
import { Pager } from "@/components/common/pager";
import { StatusBadge } from "@/components/common/status-badge";
import { ErrorState, LoadingState } from "@/components/common/states";
import { useSession } from "@/components/layout/session-provider";

interface Row { id: string; invoice_number: string; customer_name: string; equipment_name: string | null; category_name: string | null; total: number; balance_due: number; amount_credited: number; status: string; created_at: string }

export default function InvoicesPage() {
  const router = useRouter();
  const { club } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const { data, error, loading, refresh } = useApi<{ rows: Row[]; count: number }>(`/api/invoices?${params}`);
  useRealtimeRefresh(["invoices"], refresh, 1000);

  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "invoice_number", header: "Invoice", cell: ({ row }) => <span className="font-medium">{row.original.invoice_number}</span> },
    { accessorKey: "created_at", header: "Date", cell: ({ row }) => formatLocal(row.original.created_at, club.timezone, "dd MMM, hh:mm a") },
    { accessorKey: "customer_name", header: "Customer" },
    { id: "what", header: "For", cell: ({ row }) => row.original.equipment_name ?? "Counter sale" },
    { accessorKey: "total", header: "Total", meta: { className: "text-right" }, cell: ({ row }) => <span className="tabular">{formatCurrency(row.original.total)}</span> },
    { accessorKey: "balance_due", header: "Due", meta: { className: "text-right" }, cell: ({ row }) => <span className={`tabular ${row.original.balance_due > 0 ? "text-amber-300" : "text-muted-foreground"}`}>{formatCurrency(row.original.balance_due)}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];

  return (
    <>
      <PageHeader title="Invoices" description="Every bill with its payment status. Click one to collect payment, print or reverse." />
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="grid gap-2 sm:grid-cols-4">
            <Input placeholder="Invoice #, name or mobile" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} />
            <Select value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}>
              <option value="">All statuses</option>
              <option value="unpaid">Unpaid (pending / partial)</option>
              <option value="pending">Pending</option>
              <option value="partially_paid">Partially paid</option>
              <option value="paid">Paid</option>
              <option value="credit">Credit</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} />
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} />
          </div>
          {loading && !data ? <LoadingState /> : error && !data ? <ErrorState message={error} onRetry={refresh} /> : (
            <>
              <DataTable columns={columns} data={data?.rows ?? []} onRowClick={(r) => router.push(`/billing/${r.id}`)} empty="No invoices found" />
              <Pager offset={offset} limit={limit} count={data?.count ?? 0} onChange={setOffset} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
