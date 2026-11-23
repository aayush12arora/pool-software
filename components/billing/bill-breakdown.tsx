import { formatCurrency } from "@/lib/billing/money";
import { cn } from "@/lib/utils";

export interface BreakdownData {
  items: { item_type: string; description: string; quantity: number; unit_price: number; amount: number }[];
  gaming_charge: number;
  fnb_charge: number;
  subtotal: number;
  discount_amount: number;
  tax_name?: string | null;
  tax_rate?: number;
  tax_amount: number;
  rounding_adjustment: number;
  total: number;
  amount_paid?: number;
  amount_credited?: number;
  balance_due?: number;
}

function Row({ label, value, strong, muted, className }: { label: string; value: number; strong?: boolean; muted?: boolean; className?: string }) {
  return (
    <div className={cn("flex justify-between py-1 text-sm", strong && "text-base font-semibold", muted && "text-muted-foreground", className)}>
      <span>{label}</span>
      <span className="tabular">{formatCurrency(value)}</span>
    </div>
  );
}

export function BillBreakdown({ data, showPayments = false, large = false }: { data: BreakdownData; showPayments?: boolean; large?: boolean }) {
  const products = data.items.filter((i) => i.item_type === "product");
  const gaming = data.items.filter((i) => i.item_type === "gaming");
  return (
    <div className={cn(large && "text-base")}>
      <div className="space-y-1">
        {gaming.map((g, i) => (
          <div key={`g${i}`} className="flex justify-between gap-4 py-1 text-sm">
            <span className="text-muted-foreground">{g.description}</span>
            <span className="shrink-0 tabular">{formatCurrency(g.amount)}</span>
          </div>
        ))}
        {products.length > 0 && <div className="pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Food & beverages</div>}
        {products.map((p, i) => (
          <div key={`p${i}`} className="flex justify-between gap-4 py-0.5 text-sm">
            <span className="text-muted-foreground">{p.description} × {p.quantity} <span className="text-xs">@ {formatCurrency(p.unit_price)}</span></span>
            <span className="shrink-0 tabular">{formatCurrency(p.amount)}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 border-t pt-2">
        <Row label="Gaming charges" value={data.gaming_charge} muted />
        <Row label="Food & beverages" value={data.fnb_charge} muted />
        <Row label="Subtotal" value={data.subtotal} />
        {data.discount_amount > 0 && <Row label="Discount" value={-data.discount_amount} className="text-emerald-400" />}
        {data.tax_amount > 0 && <Row label={`${data.tax_name ?? "Tax"} (${data.tax_rate}%)`} value={data.tax_amount} />}
        {data.rounding_adjustment !== 0 && <Row label="Rounding" value={data.rounding_adjustment} muted />}
        <div className="mt-1 border-t pt-2"><Row label="Total payable" value={data.total} strong className={large ? "text-2xl" : ""} /></div>
        {showPayments && (
          <>
            {!!data.amount_paid && <Row label="Paid" value={data.amount_paid} muted />}
            {!!data.amount_credited && <Row label="On credit (udhaar)" value={data.amount_credited} muted />}
            {data.balance_due !== undefined && <Row label="Balance due" value={data.balance_due} strong className={data.balance_due > 0 ? "text-amber-300" : "text-emerald-400"} />}
          </>
        )}
      </div>
    </div>
  );
}
