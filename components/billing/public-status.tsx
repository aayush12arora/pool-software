"use client";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { formatCurrency } from "@/lib/billing/money";

interface S { status: string; balance_due: number; total: number; amount_paid: number }

export function PublicStatus({ token, initial, qrSvg, upiUri, qrImageUrl }: { token: string; initial: S; qrSvg: string | null; upiUri: string | null; qrImageUrl: string | null }) {
  const [s, setS] = useState(initial);
  const open = s.balance_due > 0 && s.status !== "cancelled";

  useEffect(() => {
    if (!open) return;
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/public/invoices/${token}`, { cache: "no-store" });
        const body = await res.json();
        if (body.success) setS(body.data);
      } catch {
        /* keep polling */
      }
    }, 5000);
    return () => clearInterval(t);
  }, [open, token]);

  if (s.status === "cancelled") return <p className="mt-5 text-center text-sm text-muted-foreground">This bill has been cancelled.</p>;
  if (!open) {
    return (
      <div className="mt-6 flex flex-col items-center gap-2 text-center">
        <CheckCircle2 className="h-14 w-14 text-emerald-400" />
        <div className="text-lg font-semibold">{s.status === "credit" ? "Settled on account" : "Paid — thank you!"}</div>
      </div>
    );
  }
  return (
    <div className="mt-5 flex flex-col items-center gap-3 text-center">
      <div className="text-sm text-muted-foreground">Amount due</div>
      <div className="text-3xl font-bold text-primary tabular">{formatCurrency(s.balance_due)}</div>
      {qrImageUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrImageUrl} alt="Payment QR code" className="h-56 w-56 rounded-xl bg-white object-contain p-2" />
          <p className="text-sm text-amber-300">Scan and enter exactly {formatCurrency(s.balance_due)} in your UPI app.</p>
          <p className="text-xs text-muted-foreground">Your payment is confirmed once the club verifies it in their account. This page updates automatically.</p>
        </>
      ) : qrSvg && upiUri ? (
        <>
          <div className="h-56 w-56 rounded-xl bg-white p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <a href={upiUri} className="w-full rounded-lg bg-primary px-4 py-3 font-medium text-primary-foreground">Pay with UPI app</a>
          <p className="text-xs text-muted-foreground">Your payment is confirmed once the club verifies it in their account. This page updates automatically.</p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Please pay at the counter.</p>
      )}
    </div>
  );
}
