"use client";
import { useEffect, useRef, type ReactElement } from "react";
import * as Slot from "@radix-ui/react-slot";
import { EARLY_TAP_MS } from "@/lib/early-tap";

declare global { interface Window { __harvestTap?: { el: Element; at: number; path: string } | null } }

/**
 * Wraps one button whose action is safe to happen once (answer, save, mark read, move a week, open, locate): a tap made before the app was ready
 * is played once when it is. Never for leaving, deleting, withdrawing or sending; those wait visibly (`disabled` and `aria-busy`).
 */
export function EarlyTap({ children }: { children: ReactElement }) {
  const ref = useRef<HTMLButtonElement & { __tapReady?: boolean }>(null);
  useEffect(() => {
    const button = ref.current;
    if (!button) return;
    button.__tapReady = true;
    // After the current event: a tap React delivered itself has cleared the memory by then, so it never counts twice.
    const timer = setTimeout(() => {
      const tap = window.__harvestTap;
      if (tap?.el !== button) return;
      window.__harvestTap = null;
      if (Date.now() - tap.at < EARLY_TAP_MS && tap.path === location.pathname + location.search && !button.disabled) button.click();
    });
    return () => clearTimeout(timer);
  }, []);
  return <Slot.Root ref={ref} data-early-tap="" onClick={() => { window.__harvestTap = null; }}>{children}</Slot.Root>;
}
