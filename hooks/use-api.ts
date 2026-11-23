"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api/client";

/** Minimal data-fetching hook with manual refresh and optional polling. */
export function useApi<T>(url: string | null, opts: { refreshInterval?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!url);
  const urlRef = useRef(url);
  urlRef.current = url;

  const refresh = useCallback(async () => {
    const current = urlRef.current;
    if (!current) return;
    try {
      const d = await apiFetch<T>(current);
      if (urlRef.current === current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (urlRef.current === current) setError((e as Error).message);
    } finally {
      if (urlRef.current === current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(!!url);
    void refresh();
  }, [url, refresh]);

  useEffect(() => {
    if (!opts.refreshInterval || !url) return;
    const t = setInterval(() => void refresh(), opts.refreshInterval);
    return () => clearInterval(t);
  }, [opts.refreshInterval, url, refresh]);

  return { data, error, loading, refresh, setData };
}
