"use client";
import Link from "next/link";
import { Download, Printer } from "lucide-react";
import { cn } from "@/lib/utils";

const btn = "inline-flex h-10 items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors";

export function PrintControls({ paper, invoiceId }: { paper: "58mm" | "80mm"; invoiceId: string }) {
  return (
    <div className="no-print mx-auto mb-4 flex max-w-md flex-wrap items-center justify-center gap-2">
      <button onClick={() => window.print()} className={cn(btn, "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700")}><Printer className="h-4 w-4" /> Print</button>
      {(["58mm", "80mm"] as const).map((p) => (
        <Link key={p} href={`?paper=${p}`} className={cn(btn, paper === p ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-100")}>{p.replace("mm", " mm")}</Link>
      ))}
      <a href={`/api/invoices/${invoiceId}/pdf`} className={cn(btn, "border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-100")}><Download className="h-4 w-4" /> PDF</a>
    </div>
  );
}
