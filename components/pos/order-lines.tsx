"use client";
import { Minus, Plus, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/billing/money";
import { Button } from "@/components/ui/button";

export interface Line {
  id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export function OrderLines({ items, onQuantity, busy }: { items: Line[]; onQuantity: (id: string, qty: number) => void; busy?: boolean }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-muted-foreground">No items yet — tap a product to add it.</p>;
  return (
    <div className="divide-y">
      {items.map((i) => (
        <div key={i.id} className="flex items-center gap-2 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{i.product_name}</div>
            <div className="text-xs text-muted-foreground">{formatCurrency(i.unit_price)} each</div>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy} onClick={() => onQuantity(i.id, i.quantity - 1)}><Minus /></Button>
            <span className="w-6 text-center text-sm font-semibold tabular">{i.quantity}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={busy} onClick={() => onQuantity(i.id, i.quantity + 1)}><Plus /></Button>
          </div>
          <div className="w-20 text-right text-sm font-semibold tabular">{formatCurrency(i.line_total)}</div>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400" disabled={busy} onClick={() => onQuantity(i.id, 0)}><Trash2 /></Button>
        </div>
      ))}
    </div>
  );
}
