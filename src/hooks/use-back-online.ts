"use client";
import { useEffect, useRef } from "react";

/** Calls `again` when the connection returns and when the tab is looked at again: the two moments a save that did not go through is worth another try. */
export function useBackOnline(again: () => void) {
  const latest = useRef(again);
  useEffect(() => { latest.current = again; });
  useEffect(() => {
    const online = () => latest.current();
    const shown = () => { if (document.visibilityState === "visible") latest.current(); };
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", shown);
    return () => { window.removeEventListener("online", online); document.removeEventListener("visibilitychange", shown); };
  }, []);
}
