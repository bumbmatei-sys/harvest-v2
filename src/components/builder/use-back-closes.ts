/** Harvest-owned: while something is open over the builder, the device's Back closes it instead of leaving the page. One history entry stands for "something is open". */
"use client";
import { useEffect, useRef } from "react";

const marker = "harvestLayer";
/** The browser's own name for the current history entry. It stays when the router rewrites the entry's state, which drops any marker of ours. */
const entry = () => (window as unknown as { navigation?: { currentEntry?: { key: string } | null } }).navigation?.currentEntry?.key ?? null;

export function useBackCloses(open: boolean, close: () => void) {
  const pushed = useRef(false), ours = useRef(false), key = useRef<string | null>(null), latest = useRef(close);
  useEffect(() => { latest.current = close; });
  const onIt = () => key.current ? entry() === key.current : Boolean(window.history.state?.[marker]);
  useEffect(() => {
    if (open && !pushed.current) { pushed.current = true; window.history.pushState({ ...window.history.state, [marker]: true }, ""); key.current = entry(); }
    // Closed on screen: its entry goes too. No cleanup does this, so a second development mount cannot take back an entry in use.
    else if (!open && pushed.current) { pushed.current = false; if (onIt()) { ours.current = true; window.history.back(); } }
  }, [open]);
  useEffect(() => {
    function back() {
      if (ours.current) { ours.current = false; return; }
      // Still on our own entry (returning to it from a later page) closes nothing.
      if (pushed.current && !onIt()) { pushed.current = false; latest.current(); }
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}
