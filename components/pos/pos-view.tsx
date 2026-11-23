"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Receipt, ShoppingBag, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { useApi } from "@/hooks/use-api";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ProductGrid } from "./product-grid";
import { OrderLines, type Line } from "./order-lines";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import { DiscountInput, toDiscountPayload, type DiscountState } from "@/components/billing/discount-input";
import { useSession } from "@/components/layout/session-provider";
import type { Product } from "@/types/db";

type Target = { kind: "counter"; orderId: string | null } | { kind: "session"; sessionId: string };
interface ActiveSession { id: string; customer_name: string; status: string; equipment: { name: string } | null }
interface OpenOrder { id: string; customer_name: string | null; created_at: string; items: { line_total: number }[] }

export function PosView() {
  const router = useRouter();
  const { role, club } = useSession();
  const [target, setTarget] = useState<Target>({ kind: "counter", orderId: null });
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [discount, setDiscount] = useState<DiscountState>({ type: "none", value: "" });
  const [busy, setBusy] = useState(false);
  const sessions = useApi<ActiveSession[]>("/api/sessions/active");
  const openOrders = useApi<OpenOrder[]>("/api/orders");
  const orderUrl = target.kind === "counter" ? (target.orderId ? `/api/orders/${target.orderId}` : null) : `/api/sessions/${target.sessionId}/order`;
  const order = useApi<{ items: Line[]; customer_name?: string }>(orderUrl);
  const items = order.data?.items ?? [];
  const subtotal = items.reduce((s, i) => s + i.line_total, 0);

  async function add(p: Product) {
    setBusy(true);
    try {
      let t = target;
      if (t.kind === "counter" && !t.orderId) {
        const o = await apiFetch<{ id: string }>("/api/orders", { method: "POST", json: { customer_id: customer?.id ?? null } });
        t = { kind: "counter", orderId: o.id };
        setTarget(t);
        void openOrders.refresh();
      }
      await apiFetch("/api/orders/items", {
        method: "POST",
        json: t.kind === "counter" ? { order_id: t.orderId, product_id: p.id, quantity: 1 } : { session_id: t.sessionId, product_id: p.id, quantity: 1 },
      });
      toast.success(`${p.name} added`, { duration: 1000 });
      await order.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setQty(id: string, qty: number) {
    setBusy(true);
    try {
      await apiFetch(`/api/orders/items/${id}`, { method: "PATCH", json: { quantity: Math.max(0, qty) } });
      await order.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function checkout() {
    if (target.kind !== "counter" || !target.orderId) return;
    setBusy(true);
    try {
      const inv = await apiFetch<{ id: string; invoice_number: string }>(`/api/orders/${target.orderId}/checkout`, { method: "POST", json: { discount: toDiscountPayload(discount) } });
      toast.success(`Invoice ${inv.invoice_number} created`);
      router.push(`/billing/${inv.id}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    if (target.kind !== "counter" || !target.orderId) return;
    if (!window.confirm("Cancel this counter order? Items will be returned to stock.")) return;
    try {
      await apiFetch(`/api/orders/${target.orderId}/cancel`, { method: "POST" });
      setTarget({ kind: "counter", orderId: null });
      setCustomer(null);
      void openOrders.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const targetValue = target.kind === "session" ? `s:${target.sessionId}` : target.orderId ? `o:${target.orderId}` : "new";

  return (
    <>
      <PageHeader title="Food & beverage POS" description="Sell to a running session (added to its consolidated bill) or as a separate counter sale." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card><CardContent className="pt-5"><ProductGrid onAdd={add} disabled={busy} /></CardContent></Card>
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShoppingBag className="h-4 w-4" /> Order</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <FormField label="Sell to">
                <Select
                  value={targetValue}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "new") setTarget({ kind: "counter", orderId: null });
                    else if (v.startsWith("s:")) setTarget({ kind: "session", sessionId: v.slice(2) });
                    else setTarget({ kind: "counter", orderId: v.slice(2) });
                  }}
                >
                  <option value="new">New counter sale</option>
                  {(openOrders.data ?? []).length > 0 && (
                    <optgroup label="Open counter orders">
                      {(openOrders.data ?? []).map((o) => (
                        <option key={o.id} value={`o:${o.id}`}>{o.customer_name ?? "Walk-in"} · {formatCurrency(o.items.reduce((s, i) => s + Number(i.line_total), 0))}</option>
                      ))}
                    </optgroup>
                  )}
                  {(sessions.data ?? []).filter((s) => s.status === "active").length > 0 && (
                    <optgroup label="Running sessions">
                      {(sessions.data ?? []).filter((s) => s.status === "active").map((s) => (
                        <option key={s.id} value={`s:${s.id}`}>{s.equipment?.name} · {s.customer_name}</option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              </FormField>
              {target.kind === "counter" && !target.orderId && (
                <FormField label="Customer (optional)" hint="Needed if the sale may go on credit (udhaar).">
                  <CustomerPicker value={customer} onChange={setCustomer} />
                </FormField>
              )}
              {target.kind === "counter" && target.orderId && <div className="text-sm text-muted-foreground">Customer: <b className="text-foreground">{order.data?.customer_name ?? "Walk-in"}</b></div>}
              <OrderLines items={items} onQuantity={setQty} busy={busy} />
              <div className="flex justify-between border-t pt-3 font-semibold"><span>Subtotal</span><span className="tabular">{formatCurrency(subtotal)}</span></div>
              {target.kind === "counter" ? (
                <>
                  <FormField label="Discount" hint={role === "staff" ? `Staff limit ${club.staffMaxDiscount}%` : undefined}>
                    <DiscountInput value={discount} onChange={setDiscount} maxPercent={role === "staff" ? club.staffMaxDiscount : 100} />
                  </FormField>
                  <Button size="lg" className="w-full" onClick={checkout} disabled={busy || !target.orderId || items.length === 0}>
                    {busy ? <Loader2 className="animate-spin" /> : <Receipt />} Checkout & collect payment
                  </Button>
                  {target.orderId && <Button variant="ghost" className="w-full text-red-400" onClick={cancelOrder}><Trash2 /> Cancel order</Button>}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">These items will appear on the session&apos;s final bill when the game ends.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
