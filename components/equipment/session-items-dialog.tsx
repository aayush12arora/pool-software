"use client";
import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { useApi } from "@/hooks/use-api";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductGrid } from "@/components/pos/product-grid";
import { OrderLines, type Line } from "@/components/pos/order-lines";
import type { BoardEquipment } from "./types";
import type { Product } from "@/types/db";

export function SessionItemsDialog({ equipment, onClose }: { equipment: BoardEquipment | null; onClose: () => void }) {
  const session = equipment?.session ?? null;
  const { data, refresh } = useApi<{ items: Line[]; total: number }>(session ? `/api/sessions/${session.id}/order` : null);
  const [busy, setBusy] = useState(false);

  async function add(p: Product) {
    if (!session) return;
    setBusy(true);
    try {
      await apiFetch("/api/orders/items", { method: "POST", json: { session_id: session.id, product_id: p.id, quantity: 1 } });
      toast.success(`${p.name} added`, { duration: 1200 });
      await refresh();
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
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!session} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Food & beverages · {equipment?.name}</DialogTitle>
          <DialogDescription>{session?.customer_name} — items are added to the consolidated bill when the session ends.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 md:grid-cols-[1fr_320px]">
          <ProductGrid onAdd={add} disabled={busy} />
          <div className="rounded-lg border bg-background/40 p-3">
            <div className="mb-2 text-sm font-semibold">Current order</div>
            <OrderLines items={data?.items ?? []} onQuantity={setQty} busy={busy} />
            <div className="mt-3 flex justify-between border-t pt-3 font-semibold"><span>Subtotal</span><span className="tabular">{formatCurrency(data?.total ?? 0)}</span></div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
