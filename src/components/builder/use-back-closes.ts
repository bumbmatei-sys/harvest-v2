/** Harvest-owned: while something is open over the builder, the device's Back closes it instead of leaving the page. One history entry stands for "something is open". */
"use client";
import { useEffect, useRef } from "react";

const marker = "harvestLayer";
export function useBackCloses(open: boolean, close: () => void) {
  const pushed = useRef(false), ours = useRef(false), latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (open && !pushed.current) { pushed.current = true; window.history.pushState({ ...window.history.state, [marker]: true }, ""); }
    // Closed on screen: its entry goes too. No cleanup does this, so a second development mount cannot take back an entry in use.
    else if (!open && pushed.current) { pushed.current = false; if (window.history.state?.[marker]) { ours.current = true; window.history.back(); } }
  }, [open]);
  useEffect(() => {
    function back() {
      if (ours.current) { ours.current = false; return; }
      // Still on our own entry (returning to it from a later page) closes nothing.
      if (pushed.current && !window.history.state?.[marker]) { pushed.current = false; latest.current(); }
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}
