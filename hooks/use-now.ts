"use client";
import { useEffect, useState } from "react";

/**
 * Ticking clock corrected by the server/browser offset so the displayed
 * timer stays accurate even if the device clock is wrong. Display only.
 */
export function useNow(intervalMs = 1000, serverOffsetMs = 0) {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);
  useEffect(() => {
    setNow(Date.now() + serverOffsetMs);
    const t = setInterval(() => setNow(Date.now() + serverOffsetMs), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, serverOffsetMs]);
  return now;
}
