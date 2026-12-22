"use client";
import { useCallback, useEffect, useRef } from "react";

/**
 * Lets the browser's Back close an open sheet first. `opened()` adds one history entry at the same address; Back (or `close()`, which goes back over
 * that entry) then runs `onClose`. `leave()` is for a link out of the sheet: the caller replaces the entry instead, so Back returns to the list.
 */
export function useSheetHistory(onClose: () => void) {
  const pushed = useRef(false), latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    const back = () => { if (pushed.current) { pushed.current = false; latest.current(); } };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const opened = useCallback(() => {
    if (pushed.current) return;
    // The router's own state is kept, so the same-address entry is not treated as a navigation (no refetch behind the sheet).
    window.history.pushState(window.history.state, "", window.location.href);
    pushed.current = true;
  }, []);
  const close = useCallback(() => { if (pushed.current) window.history.back(); else latest.current(); }, []);
  const leave = useCallback(() => { pushed.current = false; }, []);
  return { opened, close, leave };
}
