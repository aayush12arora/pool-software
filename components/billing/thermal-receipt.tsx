import type { ClubSettings, Invoice, InvoiceItem, Payment } from "@/types/db";
import { formatLocal } from "@/lib/time";
import { formatDuration, titleCase } from "@/lib/utils";

const amt = (n: number) => Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Line({ l, r, bold }: { l: React.ReactNode; r: React.ReactNode; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span className="min-w-0 break-words">{l}</span>
      <span className="shrink-0 text-right">{r}</span>
    </div>
  );
}

const Rule = () => <div className="my-1.5 border-t border-dashed border-black" />;

/** Thermal printer receipt (58mm / 80mm) — monochrome, no dashboard chrome. */
export function ThermalReceipt({ invoice: inv, items, payments, settings, paper }: { invoice: Invoice; items: InvoiceItem[]; payments: Payment[]; settings: ClubSettings; paper: "58mm" | "80mm" }) {
  const tz = settings.timezone;
  const products = items.filter((i) => i.item_type === "product");
  const gaming = items.filter((i) => i.item_type === "gaming");
  const methods = payments.reduce<Record<string, number>>((acc, p) => {
    acc[p.method] = (acc[p.method] ?? 0) + p.amount;
    return acc;
  }, {});
  return (
    <div className={`receipt ${paper === "58mm" ? "receipt-58" : "receipt-80"} p-3 shadow-lg`}>
      <div className="text-center">
        {settings.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={settings.logo_url} alt="" className="mx-auto mb-1 max-h-[18mm] max-w-[60%] object-contain grayscale" />
        )}
        <div className="text-[1.3em] font-bold">{settings.club_name}</div>
        {settings.receipt_header && <div>{settings.receipt_header}</div>}
        {settings.address && <div>{settings.address}</div>}
        {settings.phone && <div>Ph: {settings.phone}</div>}
        {settings.email && <div>{settings.email}</div>}
        {settings.gstin && <div>GSTIN: {settings.gstin}</div>}
      </div>
      <Rule />
      <Line l="Invoice" r={inv.invoice_number} bold />
      <Line l="Date" r={formatLocal(inv.created_at, tz, "dd/MM/yyyy hh:mm a")} />
      <Line l="Customer" r={inv.customer_name} />
      {inv.customer_mobile && <Line l="Mobile" r={inv.customer_mobile} />}
      {inv.equipment_name && (
        <>
          <Rule />
          <Line l="Table" r={inv.equipment_name} />
          <Line l="Game" r={inv.category_name ?? "—"} />
          <Line l="Start" r={formatLocal(inv.session_start, tz, "hh:mm a")} />
          <Line l="End" r={formatLocal(inv.session_end, tz, "hh:mm a")} />
          <Line l="Duration" r={formatDuration(inv.duration_minutes ?? 0)} />
          {inv.rate_label && <Line l="Rate" r={inv.rate_label.replace("₹", "Rs.")} />}
        </>
      )}
      <Rule />
      {gaming.map((g) => <Line key={g.id} l="Gaming charges" r={amt(g.amount)} />)}
      {products.length > 0 && (
        <>
          <div className="mt-1 font-bold">Food & Beverages</div>
          {products.map((p) => (
            <div key={p.id}>
              <div>{p.description}</div>
              <Line l={`  ${p.quantity} x ${amt(p.unit_price)}`} r={amt(p.amount)} />
            </div>
          ))}
        </>
      )}
      <Rule />
      <Line l="Subtotal" r={amt(inv.subtotal)} />
      {inv.discount_amount > 0 && <Line l="Discount" r={`-${amt(inv.discount_amount)}`} />}
      {inv.tax_amount > 0 && <Line l={`${inv.tax_name ?? "Tax"} ${inv.tax_rate}%`} r={amt(inv.tax_amount)} />}
      {inv.rounding_adjustment !== 0 && <Line l="Round off" r={amt(inv.rounding_adjustment)} />}
      <Line l="TOTAL" r={`Rs. ${amt(inv.total)}`} bold />
      <Rule />
      {Object.entries(methods).filter(([, v]) => v !== 0).map(([m, v]) => <Line key={m} l={`Paid (${titleCase(m === "credit" ? "credit/udhaar" : m)})`} r={amt(v)} />)}
      <Line l="Amount paid" r={amt(inv.amount_paid)} />
      {inv.amount_credited > 0 && <Line l="On credit" r={amt(inv.amount_credited)} />}
      <Line l="Balance due" r={amt(inv.balance_due)} bold />
      <Line l="Status" r={titleCase(inv.status)} />
      <Rule />
      <div className="text-center">{settings.receipt_footer}</div>
      <div className="mt-1 text-center text-[0.85em]">Printed {formatLocal(new Date(), tz, "dd/MM/yyyy hh:mm a")}</div>
    </div>
  );
}
