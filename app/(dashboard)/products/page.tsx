"use client";
import { useState } from "react";
import { toast } from "sonner";
import { History, PackagePlus, Pencil, Plus } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { apiFetch } from "@/lib/api/client";
import { formatCurrency } from "@/lib/billing/money";
import { formatLocal } from "@/lib/time";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { FormField } from "@/components/ui/form-field";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState, LoadingState } from "@/components/common/states";
import { ProductDialog } from "@/components/pos/product-dialog";
import { useCan, useSession } from "@/components/layout/session-provider";
import type { Product, ProductCategory } from "@/types/db";

export default function ProductsPage() {
  const { club } = useSession();
  const canManage = useCan("products.manage");
  const canAdjust = useCan("inventory.adjust");
  const { data, error, loading, refresh } = useApi<Product[]>(`/api/products${canManage ? "?all=true" : ""}`);
  const cats = useApi<ProductCategory[]>("/api/product-categories");
  useRealtimeRefresh(["products"], refresh);
  const [edit, setEdit] = useState<Product | null | "new">(null);
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [change, setChange] = useState("");
  const [reason, setReason] = useState<"restock" | "adjustment">("restock");
  const [note, setNote] = useState("");
  const [historyFor, setHistoryFor] = useState<Product | null>(null);
  const history = useApi<{ movements: { id: string; change: number; stock_after: number; reason: string; note: string | null; created_at: string; staff: { full_name: string } | null }[] }>(historyFor ? `/api/products/${historyFor.id}` : null);
  const [newCat, setNewCat] = useState("");

  async function saveStock() {
    if (!stockFor) return;
    try {
      await apiFetch(`/api/products/${stockFor.id}/stock`, { method: "POST", json: { change: Number(change), reason, note: note || null } });
      toast.success("Stock updated");
      setStockFor(null);
      setChange("");
      setNote("");
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function addCategory() {
    if (!newCat.trim()) return;
    try {
      await apiFetch("/api/product-categories", { method: "POST", json: { name: newCat.trim(), sort_order: (cats.data?.length ?? 0) + 1 } });
      setNewCat("");
      void cats.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;

  return (
    <>
      <PageHeader title="Products & stock" description="Food & beverage catalogue and inventory." actions={canManage && <Button onClick={() => setEdit("new")}><Plus /> New product</Button>} />
      {canManage && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Categories:</span>
          {(cats.data ?? []).map((c) => <Badge key={c.id} variant="secondary">{c.name}</Badge>)}
          <Input className="h-8 w-40" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <Button size="sm" variant="outline" onClick={addCategory}>Add</Button>
        </div>
      )}
      <Card><CardContent className="pt-4">
        <Table>
          <TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Price</TableHead>{canManage && <TableHead className="text-right">Cost</TableHead>}<TableHead className="text-right">Stock</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(data ?? []).map((p) => {
              const low = p.track_inventory && p.stock <= p.low_stock_threshold;
              return (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-secondary">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.image_url && <img src={p.image_url} alt="" className="h-full w-full object-cover" />}
                      </div>
                      <div><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{p.sku}</div></div>
                    </div>
                  </TableCell>
                  <TableCell>{p.category?.name}</TableCell>
                  <TableCell className="text-right tabular">{formatCurrency(p.price)}</TableCell>
                  {canManage && <TableCell className="text-right tabular text-muted-foreground">{p.cost_price !== null ? formatCurrency(p.cost_price) : "—"}</TableCell>}
                  <TableCell className={`text-right font-semibold tabular ${p.stock <= 0 && p.track_inventory ? "text-red-400" : low ? "text-amber-400" : ""}`}>{p.track_inventory ? p.stock : "∞"}</TableCell>
                  <TableCell>{p.is_active ? <Badge>Active</Badge> : <Badge variant="muted">Disabled</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {canAdjust && p.track_inventory && <Button size="icon" variant="ghost" title="Adjust stock" onClick={() => setStockFor(p)}><PackagePlus /></Button>}
                    {canAdjust && <Button size="icon" variant="ghost" title="Stock history" onClick={() => setHistoryFor(p)}><History /></Button>}
                    {canManage && <Button size="icon" variant="ghost" title="Edit" onClick={() => setEdit(p)}><Pencil /></Button>}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent></Card>

      <ProductDialog open={edit !== null} onClose={() => setEdit(null)} product={edit === "new" ? null : edit} categories={cats.data ?? []} onSaved={refresh} />

      <Dialog open={!!stockFor} onOpenChange={(o) => !o && setStockFor(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Adjust stock · {stockFor?.name}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Current stock: <b className="text-foreground">{stockFor?.stock}</b>. Use a negative number to remove (damage, expiry).</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Change (+/-)"><Input type="number" value={change} onChange={(e) => setChange(e.target.value)} /></FormField>
            <FormField label="Reason"><Select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}><option value="restock">Restock</option><option value="adjustment">Adjustment</option></Select></FormField>
            <FormField label="Note" className="sm:col-span-2"><Input value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setStockFor(null)}>Cancel</Button><Button onClick={saveStock} disabled={!Number(change)}>Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyFor} onOpenChange={(o) => !o && setHistoryFor(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Stock history · {historyFor?.name}</DialogTitle></DialogHeader>
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Reason</TableHead><TableHead className="text-right">Change</TableHead><TableHead className="text-right">After</TableHead><TableHead>By</TableHead></TableRow></TableHeader>
            <TableBody>
              {(history.data?.movements ?? []).map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap">{formatLocal(m.created_at, club.timezone, "dd MMM, hh:mm a")}</TableCell>
                  <TableCell>{m.reason}{m.note && <div className="text-xs text-muted-foreground">{m.note}</div>}</TableCell>
                  <TableCell className={`text-right tabular ${m.change < 0 ? "text-red-400" : "text-emerald-400"}`}>{m.change > 0 ? `+${m.change}` : m.change}</TableCell>
                  <TableCell className="text-right tabular">{m.stock_after}</TableCell>
                  <TableCell className="text-xs">{m.staff?.full_name ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DialogContent>
      </Dialog>
    </>
  );
}
