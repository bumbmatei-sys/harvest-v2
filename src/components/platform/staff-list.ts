"use client";
import { useEffect, useRef } from "react";

/** A staff page's table as the drawing's lists (harvest-team `dmins`): rows in one white soft card, round chips and buttons. */
export const staffTable = [
  "[&_[data-slot=data-table-results]]:rounded-[20px] [&_[data-slot=data-table-results]]:border-0 [&_[data-slot=data-table-results]]:shadow-soft",
  "[&_[data-slot=tabs-list]]:!h-auto [&_[data-slot=tabs-list]]:p-1 [&_[data-slot=tabs-trigger-pill]]:border-transparent [&_[data-slot=tabs-trigger-pill]]:bg-card [&_[data-slot=tabs-trigger-pill]]:shadow-soft",
  "[&_[data-state=active]_[data-slot=tabs-trigger-pill]]:bg-foreground/10 [&_[data-slot=button]]:rounded-full [&_td]:h-16 [&_td:first-child]:ps-4 [&_th:first-child]:ps-4 [&_td:last-child]:pe-4",
  // An empty list stands on the page with its drawing, without the white box.
  "[&_[data-slot=data-table-results]:has([data-slot=data-table-empty])]:!bg-transparent [&_[data-slot=data-table-results]:has([data-slot=data-table-empty])]:shadow-none",
].join(" ");

/**
 * A list that renews itself, so it needs no Refresh button: it loads again when the person comes back to the window, at most once a minute (every load of
 * a list is written to the staff History, so there is no timer).
 */
export function useRenew(renew: () => void) {
  const latest = useRef(renew);
  useEffect(() => { latest.current = renew; });
  useEffect(() => {
    let last = Date.now();
    const again = () => { if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return; last = Date.now(); latest.current(); };
    window.addEventListener("focus", again); document.addEventListener("visibilitychange", again);
    return () => { window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again); };
  }, []);
}
