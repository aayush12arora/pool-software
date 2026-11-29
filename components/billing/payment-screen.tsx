"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Ban, CheckCircle2, CircleDot, Copy, Download, Eye, EyeOff, Printer, Undo2 } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { apiFetch } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { cn, formatDuration, titleCase } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/common/status-badge";
import { BillBreakdown } from "./bill-breakdown";
import { PaymentForm } from "./payment-form";
import { UpiQr } from "./upi-qr";
import { chooseQr } from "@/lib/payments/qr-choice";
import type { Invoice, InvoiceItem, Payment, PaymentMethod } from "@/types/db";

type Detail = { invoice: Invoice; items: InvoiceItem[]; payments: (Payment & { staff?: { full_name: string } | null })[]; upi_uri: string | null };

export function PaymentScreen({ initial, club, perms, publicUrl }: {
  initial: Detail;
  club: { name: string; logoUrl: string | null; timezone: string; upiId: string | null; upiEnabled: boolean; qrMode: "dynamic" | "uploaded"; paymentQrUrl: string | null; receiptPaper: "58mm" | "80mm"; methods: PaymentMethod[] };
  perms: { canVerifyUpi: boolean; canRecord: boolean; canReverse: boolean; canCancel: boolean };
  publicUrl: string;
}) {
  const { data, refresh } = useApi<Detail>(`/api/invoices/${initial.invoice.id}`, { refreshInterval: 15_000 });
  useRealtimeRefresh(["invoices", "payments"], refresh, 250);
  const d = data ?? initial;
  const inv = d.invoice;
  const [customerMode, setCustomerMode] = useState(false);
  const settled = inv.balance_due <= 0 && inv.status !== "cancelled";
  const qr = chooseQr({ qr_mode: club.qrMode, payment_qr_url: club.paymentQrUrl, upi_enabled: club.upiEnabled }, inv, d.upi_uri);

  async function reverse(p: Payment) {
    const reason = window.prompt(`Reverse ${p.method.toUpperCase()} payment of ${formatCurrency(p.amount)}? Enter a reason:`);
    if (!reason) return;
    try {
      await apiFetch(`/api/payments/${p.id}/reverse`, { method: "POST", json: { reason } });
      toast.success("Payment reversed");
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function cancelInvoice() {
    const reason = window.prompt("Cancel this invoice? Enter a reason (all payments must be reversed first):");
    if (!reason) return;
    try {
      await apiFetch(`/api/invoices/${inv.id}/cancel`, { method: "POST", json: { reason } });
      toast.success("Invoice cancelled");
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const customerPanel = (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b bg-gradient-to-r from-emerald-500/10 to-transparent px-6 py-5">
        {club.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={club.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/30"><CircleDot className="h-6 w-6 text-primary" /></div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-semibold">{club.name}</div>
          <div className="text-xs text-muted-foreground">Invoice {inv.invoice_number} · {formatLocal(inv.created_at, club.timezone)}</div>
        </div>
        <StatusBadge status={inv.status} className="text-sm" />
      </div>
      <CardContent className="grid gap-6 p-6 md:grid-cols-2">
        <div>
          <div className="mb-3">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">Customer</div>
            <div className="text-lg font-semibold">{inv.customer_name}</div>
            {inv.equipment_name && (
              <div className="mt-1 text-sm text-muted-foreground">
                {inv.equipment_name} · {inv.category_name}
                {inv.duration_minutes !== null && <> · {formatDuration(inv.duration_minutes)}</>}
                {inv.session_start && <div className="text-xs">{formatLocal(inv.session_start, club.timezone, "hh:mm a")} – {formatLocal(inv.session_end, club.timezone, "hh:mm a")}</div>}
              </div>
            )}
          </div>
          <BillBreakdown data={{ ...inv, items: d.items }} showPayments />
        </div>
        <div className="flex flex-col items-center justify-center gap-4 text-center">
          {settled ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <CheckCircle2 className="h-20 w-20 text-emerald-400" />
              <div className="text-2xl font-semibold">{inv.status === "credit" ? "Settled on credit" : "Payment received"}</div>
              <div className="text-muted-foreground">Thank you for playing with us!</div>
            </div>
          ) : inv.status === "cancelled" ? (
            <div className="py-6 text-lg text-muted-foreground">This invoice was cancelled.</div>
          ) : qr.kind === "image" ? (
            <>
              <div className="text-sm text-muted-foreground">Scan with any UPI app to pay</div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr.url} alt="Payment QR code" className="rounded-2xl bg-white object-contain p-3 shadow-lg shadow-emerald-500/10" style={{ width: customerMode ? 320 : 260, height: customerMode ? 320 : 260 }} />
              <div className="text-3xl font-bold tabular text-primary">{formatCurrency(inv.balance_due)}</div>
              <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">Enter exactly <b>{formatCurrency(inv.balance_due)}</b> in your UPI app</div>
              <ol className="max-w-xs space-y-1 text-left text-xs text-muted-foreground">
                <li>1. Open GPay, PhonePe, Paytm or your bank app and scan.</li>
                <li>2. Type the amount shown above and pay.</li>
                <li>3. Show the success screen to staff; we confirm it in our account.</li>
              </ol>
            </>
          ) : qr.kind === "dynamic" && d.upi_uri ? (
            <>
              <div className="text-sm text-muted-foreground">Scan with any UPI app to pay</div>
              <UpiQr value={d.upi_uri} size={customerMode ? 320 : 260} />
              <div className="text-3xl font-bold tabular text-primary">{formatCurrency(inv.balance_due)}</div>
              <div className="text-xs text-muted-foreground">Paying to <span className="font-medium text-foreground">{club.upiId}</span></div>
              <ol className="max-w-xs space-y-1 text-left text-xs text-muted-foreground">
                <li>1. Open GPay, PhonePe, Paytm or your bank app.</li>
                <li>2. Scan the code — the exact amount is pre-filled.</li>
                <li>3. Show the success screen to staff; we confirm it in our account.</li>
              </ol>
              <a href={d.upi_uri} className="text-xs text-primary underline md:hidden">Open UPI app on this phone</a>
            </>
          ) : (
            <div className="space-y-2 py-6">
              <div className="text-3xl font-bold tabular">{formatCurrency(inv.balance_due)}</div>
              <div className="text-sm text-muted-foreground">Please pay at the counter.{!club.upiEnabled || !club.upiId ? " (UPI QR not configured)" : ""}</div>
            </div>
          )}
          {!settled && inv.status !== "cancelled" && (
            <div className="flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1 text-xs text-amber-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" /> Awaiting payment confirmation
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild><Link href="/equipment"><ArrowLeft /> Live floor</Link></Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setCustomerMode((m) => !m)}>{customerMode ? <EyeOff /> : <Eye />}{customerMode ? "Staff view" : "Customer display"}</Button>
          <Button variant="outline" size="sm" asChild><Link href={`/billing/${inv.id}/receipt?paper=${club.receiptPaper}`} target="_blank"><Printer /> Receipt</Link></Button>
          <Button variant="outline" size="sm" asChild><a href={`/api/invoices/${inv.id}/pdf`}><Download /> PDF</a></Button>
          {perms.canCancel && inv.status !== "cancelled" && inv.amount_paid === 0 && inv.amount_credited === 0 && (
            <Button variant="outline" size="sm" className="text-red-400" onClick={cancelInvoice}><Ban /> Cancel invoice</Button>
          )}
        </div>
      </div>

      <div className={cn("grid gap-6", !customerMode && "lg:grid-cols-[1fr_380px]")}>
        {customerPanel}
        {!customerMode && (
          <div className="space-y-4">
            {perms.canRecord && !settled && inv.status !== "cancelled" && (
              <Card>
                <CardHeader><CardTitle className="text-base">Collect payment</CardTitle></CardHeader>
                <CardContent>
                  <PaymentForm key={`${inv.balance_due}`} invoiceId={inv.id} balanceDue={inv.balance_due} hasCustomer={!!inv.customer_id} methods={club.methods} canVerifyUpi={perms.canVerifyUpi} onRecorded={refresh} />
                </CardContent>
              </Card>
            )}
            {settled && (
              <Card>
                <CardContent className="space-y-2 pt-5">
                  <Button className="w-full" asChild><Link href={`/billing/${inv.id}/receipt?paper=${club.receiptPaper}`} target="_blank"><Printer /> Print receipt</Link></Button>
                  <Button className="w-full" variant="secondary" asChild><Link href="/equipment">Back to live floor</Link></Button>
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader><CardTitle className="text-base">Payments</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {d.payments.length === 0 && <p className="text-sm text-muted-foreground">No payments recorded yet.</p>}
                {d.payments.map((p) => {
                  const reversed = d.payments.some((x) => x.reverses_payment_id === p.id);
                  return (
                    <div key={p.id} className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-sm", p.kind === "reversal" && "border-red-500/30 bg-red-500/5")}>
                      <div>
                        <div className="font-medium">{titleCase(p.method)}{p.kind === "reversal" && " · reversal"}{reversed && <span className="ml-1 text-xs text-muted-foreground">(reversed)</span>}</div>
                        <div className="text-xs text-muted-foreground">{formatLocal(p.created_at, club.timezone, "dd MMM, hh:mm a")}{p.reference && ` · ${p.reference}`} · {p.verification_source}{p.staff?.full_name && ` · ${p.staff.full_name}`}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className={cn("font-semibold tabular", p.amount < 0 && "text-red-400")}>{formatCurrency(p.amount)}</span>
                        {perms.canReverse && p.kind !== "reversal" && !reversed && <Button variant="ghost" size="icon" className="h-7 w-7" title="Reverse" onClick={() => reverse(p)}><Undo2 /></Button>}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-2 pt-5 text-xs text-muted-foreground">
                <div>Customer can also view this bill on their phone:</div>
                <div className="flex gap-2">
                  <code className="flex-1 truncate rounded bg-muted px-2 py-1.5">{publicUrl}</code>
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => { void navigator.clipboard.writeText(publicUrl); toast.success("Link copied"); }}><Copy /></Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
