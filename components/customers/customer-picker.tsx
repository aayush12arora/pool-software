"use client";
import { useEffect, useState } from "react";
import { Search, UserRound, X } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/common/money";

export interface PickedCustomer {
  id: string;
  full_name: string;
  mobile: string | null;
  balance?: number;
}

/** Search-as-you-type customer selector (name or mobile). */
export function CustomerPicker({ value, onChange, autoFocus }: { value: PickedCustomer | null; onChange: (c: PickedCustomer | null) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedCustomer[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (value || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const d = await apiFetch<{ rows: PickedCustomer[] }>(`/api/customers?q=${encodeURIComponent(q.trim())}&limit=8`, { signal: ctrl.signal });
        setResults(d.rows);
      } catch {
        /* ignore aborted */
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, value]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/5 px-3 py-2">
        <div className="flex items-center gap-3">
          <UserRound className="h-4 w-4 text-primary" />
          <div>
            <div className="text-sm font-medium">{value.full_name}</div>
            <div className="text-xs text-muted-foreground">
              {value.mobile ?? "No mobile"}
              {!!value.balance && value.balance > 0 && <> · Dues <Money value={value.balance} className="text-amber-400" /></>}
            </div>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={() => onChange(null)}><X /></Button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
      <Input className="pl-9" placeholder="Search registered customers by name or mobile" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} />
      {(results.length > 0 || loading) && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border bg-popover shadow-xl">
          {loading && results.length === 0 && <div className="px-3 py-2 text-sm text-muted-foreground">Searching…</div>}
          {results.map((c) => (
            <button key={c.id} type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => { onChange(c); setQ(""); }}>
              <span>{c.full_name} <span className="text-muted-foreground">{c.mobile}</span></span>
              {!!c.balance && c.balance > 0 && <Money value={c.balance} className="text-xs text-amber-400" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
