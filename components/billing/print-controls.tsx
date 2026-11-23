"use client";
import Link from "next/link";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintControls({ paper, invoiceId }: { paper: "58mm" | "80mm"; invoiceId: string }) {
  return (
    <div className="no-print mx-auto mb-4 flex max-w-md flex-wrap items-center justify-center gap-2">
      <Button onClick={() => window.print()}><Printer /> Print</Button>
      <Button variant={paper === "58mm" ? "secondary" : "outline"} className="text-foreground" asChild><Link href={`?paper=58mm`}>58 mm</Link></Button>
      <Button variant={paper === "80mm" ? "secondary" : "outline"} className="text-foreground" asChild><Link href={`?paper=80mm`}>80 mm</Link></Button>
      <Button variant="outline" className="text-foreground" asChild><a href={`/api/invoices/${invoiceId}/pdf`}><Download /> PDF</a></Button>
    </div>
  );
}
