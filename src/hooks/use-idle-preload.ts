"use client";
import { useEffect } from "react";

/**
 * Starts loading a lazily split part of the app (next/dynamic) once the page is idle, so a window or panel that shows it later opens without
 * waiting for its code. The page's own first load stays without it (Phase 8 speed). A failed fetch is ignored: rendering the part loads it again.
 */
export function useIdlePreload(load: () => Promise<unknown>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => { load().catch(() => {}); };
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(run, 2000);
    return () => window.clearTimeout(handle);
  }, [load, enabled]);
}
