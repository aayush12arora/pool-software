"use client";
import { useEffect, useRef } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * Subscribe to Postgres changes on the given tables and call `onChange`
 * (debounced). Realtime only *signals* a change; data is always re-read from
 * the API so the database stays the source of truth.
 */
export function useRealtimeRefresh(tables: string[], onChange: () => void, debounceMs = 400) {
  const cb = useRef(onChange);
  cb.current = onChange;
  const key = tables.join(",");

  useEffect(() => {
    let supabase;
    try {
      supabase = getBrowserSupabase();
    } catch {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => cb.current(), debounceMs);
    };
    const channel = supabase.channel(`rt-${key}-${Math.random().toString(36).slice(2, 8)}`);
    for (const table of key.split(",")) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, fire);
    }
    channel.subscribe();
    // Refetch when the tab regains focus (covers missed events while asleep).
    const onVisible = () => document.visibilityState === "visible" && fire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [key, debounceMs]);
}
