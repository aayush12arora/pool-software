"use client";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { formatCurrency } from "@/lib/billing/money";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/common/states";
import type { Product } from "@/types/db";

export function ProductGrid({ onAdd, disabled }: { onAdd: (p: Product) => void; disabled?: boolean }) {
  const { data, loading, refresh } = useApi<Product[]>("/api/products");
  useRealtimeRefresh(["products"], refresh);
  const [cat, setCat] = useState<string>("all");
  const [q, setQ] = useState("");
  const categories = useMemo(() => {
    const m = new Map<string, { id: string; name: string; sort: number }>();
    for (const p of data ?? []) if (p.category) m.set(p.category.id, { id: p.category.id, name: p.category.name, sort: p.category.sort_order });
    return [...m.values()].sort((a, b) => a.sort - b.sort);
  }, [data]);
  const list = (data ?? []).filter((p) => (cat === "all" || p.category_id === cat) && (!q || p.name.toLowerCase().includes(q.toLowerCase()) || p.sku?.toLowerCase().includes(q.toLowerCase())));

  if (loading && !data) return <LoadingState />;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search products or SKU" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {[{ id: "all", name: "All" }, ...categories].map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} className={cn("whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium", cat === c.id ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {list.map((p) => {
          const out = p.track_inventory && p.stock <= 0;
          const low = p.track_inventory && p.stock > 0 && p.stock <= p.low_stock_threshold;
          return (
            <button
              key={p.id}
              disabled={disabled}
              onClick={() => onAdd(p)}
              className={cn("flex flex-col items-start overflow-hidden rounded-lg border bg-secondary/40 p-3 text-left transition-colors hover:border-primary/60 hover:bg-secondary disabled:opacity-50", out && "opacity-60")}
            >
              {p.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.image_url} alt="" loading="lazy" className="-mx-3 -mt-3 mb-2 aspect-[4/3] w-[calc(100%+1.5rem)] max-w-none object-cover" />
              )}
              <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
              <span className="mt-1 text-sm font-semibold text-primary tabular">{formatCurrency(p.price)}</span>
              {p.track_inventory && <span className={cn("mt-0.5 text-[11px]", out ? "text-red-400" : low ? "text-amber-400" : "text-muted-foreground")}>{out ? "Out of stock" : `${p.stock} in stock`}</span>}
            </button>
          );
        })}
        {list.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">No products found.</p>}
      </div>
    </div>
  );
}
