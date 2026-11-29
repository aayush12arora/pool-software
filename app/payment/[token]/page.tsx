import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CircleDot } from "lucide-react";
import { getInvoiceByToken } from "@/services/invoice.service";
import { getSettings, publicSettings } from "@/services/settings.service";
import { upiLinkFor } from "@/services/payment.service";
import { chooseQr } from "@/lib/payments/qr-choice";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { PublicStatus } from "@/components/billing/public-status";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your bill", robots: { index: false, follow: false } };

/** Public customer bill page (unguessable token). Read-only: it can never mark anything paid. */
export default async function PublicPaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let detail;
  try {
    detail = await getInvoiceByToken(token);
  } catch {
    notFound();
  }
  const settings = await getSettings();
  const club = publicSettings(settings);
  const inv = detail.invoice;
  const uri = upiLinkFor(settings, inv);
  const choice = chooseQr(settings, inv, uri);
  const qr = choice.kind === "dynamic" ? await QRCode.toString(choice.uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null;

  return (
    <div className="mx-auto max-w-md p-4">
      <div className="rounded-2xl border bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center gap-3">
          {club.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={club.logo_url} alt="" className="h-11 w-11 rounded-xl object-cover" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15"><CircleDot className="h-5 w-5 text-primary" /></div>
          )}
          <div>
            <div className="font-semibold">{club.club_name}</div>
            <div className="text-xs text-muted-foreground">Invoice {inv.invoice_number} · {formatLocal(inv.created_at, club.timezone)}</div>
          </div>
        </div>
        <div className="mb-3 text-sm">Hi <b>{inv.customer_name}</b>, here is your bill.</div>
        <div className="space-y-1 rounded-lg bg-secondary/50 p-3 text-sm">
          {detail.items.map((i) => (
            <div key={i.id} className="flex justify-between gap-3"><span className="text-muted-foreground">{i.description}{i.item_type === "product" && ` × ${i.quantity}`}</span><span className="tabular">{formatCurrency(i.amount)}</span></div>
          ))}
          {inv.discount_amount > 0 && <div className="flex justify-between text-emerald-400"><span>Discount</span><span>-{formatCurrency(inv.discount_amount)}</span></div>}
          {inv.tax_amount > 0 && <div className="flex justify-between"><span>{inv.tax_name} ({inv.tax_rate}%)</span><span>{formatCurrency(inv.tax_amount)}</span></div>}
          <div className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span>{formatCurrency(inv.total)}</span></div>
        </div>
        <PublicStatus token={token} initial={{ status: inv.status, balance_due: inv.balance_due, total: inv.total, amount_paid: inv.amount_paid }} qrSvg={qr} upiUri={choice.kind === "dynamic" ? choice.uri : null} qrImageUrl={choice.kind === "image" ? choice.url : null} />
      </div>
      <p className="mt-4 text-center text-xs text-muted-foreground">{club.receipt_footer}</p>
    </div>
  );
}
