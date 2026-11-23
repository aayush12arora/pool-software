"use client";
import { useEffect, useMemo, useState } from "react";
import { useApi } from "@/hooks/use-api";
import { useRealtimeRefresh } from "@/hooks/use-realtime";
import { useNow } from "@/hooks/use-now";
import { ErrorState, LoadingState, EmptyState } from "@/components/common/states";
import { EquipmentCard } from "./equipment-card";
import { StartSessionDialog } from "./start-session-dialog";
import { EndSessionDialog } from "./end-session-dialog";
import { SessionItemsDialog } from "./session-items-dialog";
import type { BoardEquipment, BoardResponse } from "./types";

export function EquipmentBoard() {
  const { data, error, loading, refresh } = useApi<BoardResponse>("/api/equipment", { refreshInterval: 60_000 });
  useRealtimeRefresh(["gaming_equipment", "gaming_sessions", "invoices", "order_items"], refresh);

  // Clock skew between this device and the database clock (display only).
  const [offset, setOffset] = useState(0);
  const serverTime = data?.server_time;
  useEffect(() => {
    if (serverTime) setOffset(new Date(serverTime).getTime() - Date.now());
  }, [serverTime]);
  const now = useNow(1000, offset);

  const [startFor, setStartFor] = useState<BoardEquipment | null>(null);
  const [endFor, setEndFor] = useState<BoardEquipment | null>(null);
  const [itemsFor, setItemsFor] = useState<BoardEquipment | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, { name: string; color: string; sort: number; items: BoardEquipment[] }>();
    for (const e of data?.equipment ?? []) {
      const key = e.category?.id ?? "other";
      const g = map.get(key) ?? { name: e.category?.name ?? "Other", color: e.category?.color ?? "#10b981", sort: e.category?.sort_order ?? 999, items: [] };
      g.items.push(e);
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => a.sort - b.sort);
  }, [data]);

  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState message={error} onRetry={refresh} />;
  if (!groups.length) return <EmptyState title="No equipment yet" description="The owner can add tables and machines in Settings → Equipment." />;

  return (
    <>
      <div className="space-y-8">
        {groups.map((g) => (
          <section key={g.name}>
            <div className="mb-3 flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color }} />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{g.name}</h2>
              <span className="text-xs text-muted-foreground">· {g.items.filter((i) => i.status === "available").length}/{g.items.length} free</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {g.items.map((e) => (
                <EquipmentCard key={e.id} equipment={e} now={now} onStart={() => setStartFor(e)} onEnd={() => setEndFor(e)} onItems={() => setItemsFor(e)} onChanged={refresh} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <StartSessionDialog equipment={startFor} onClose={() => setStartFor(null)} onStarted={refresh} />
      <EndSessionDialog equipment={endFor} onClose={() => setEndFor(null)} onEnded={refresh} />
      <SessionItemsDialog equipment={itemsFor} onClose={() => { setItemsFor(null); void refresh(); }} />
    </>
  );
}
