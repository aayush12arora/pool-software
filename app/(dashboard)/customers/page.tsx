"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { UserPlus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/common/data-table";
import { Pager } from "@/components/common/pager";
import { ErrorState, LoadingState } from "@/components/common/states";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { useCan, useSession } from "@/components/layout/session-provider";

interface Row { id: string; full_name: string; mobile: string | null; created_at: string; balance: number }

export default function CustomersPage() {
  const router = useRouter();
  const { club } = useSession();
  const canCreate = useCan("customers.create");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const limit = 50;
  const { data, error, loading, refresh } = useApi<{ rows: Row[]; count: number }>(`/api/customers?limit=${limit}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: "full_name", header: "Name", cell: ({ row }) => <span className="font-medium">{row.original.full_name}</span> },
    { accessorKey: "mobile", header: "Mobile", cell: ({ row }) => row.original.mobile ?? "—" },
    { accessorKey: "created_at", header: "Registered", cell: ({ row }) => formatLocal(row.original.created_at, club.timezone, "dd MMM yyyy") },
    { accessorKey: "balance", header: "Outstanding", meta: { className: "text-right" }, cell: ({ row }) => <span className={`tabular ${row.original.balance > 0 ? "font-semibold text-amber-300" : "text-muted-foreground"}`}>{formatCurrency(row.original.balance)}</span> },
  ];
  return (
    <>
      <PageHeader title="Customers" description="Registered players, their history and udhaar ledger." actions={canCreate && <Button onClick={() => setOpen(true)}><UserPlus /> New customer</Button>} />
      <Card>
        <CardContent className="space-y-4 pt-5">
          <Input placeholder="Search by name or mobile" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} className="max-w-sm" />
          {loading && !data ? <LoadingState /> : error && !data ? <ErrorState message={error} onRetry={refresh} /> : (
            <>
              <DataTable columns={columns} data={data?.rows ?? []} onRowClick={(r) => router.push(`/customers/${r.id}`)} empty="No customers found" />
              <Pager offset={offset} limit={limit} count={data?.count ?? 0} onChange={setOffset} />
            </>
          )}
        </CardContent>
      </Card>
      <CustomerFormDialog open={open} onClose={() => setOpen(false)} onSaved={(c) => router.push(`/customers/${c.id}`)} />
    </>
  );
}
