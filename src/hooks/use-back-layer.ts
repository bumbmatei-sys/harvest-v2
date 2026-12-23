"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { backLayers, keepMarks } from "@/lib/back-layers";

// Loaded again on an entry a closed layer left behind (a reload): the listener has to exist before the first Back.
if (typeof window !== "undefined") {
  keepMarks(window.history, () => window.location.href);
  if (window.history.state?.harvestLayer) backLayers();
}

/**
 * The open state of a sheet, dialog or menu, joined to the back button. Works controlled or not. `backCloses={false}` is for a surface that
 * already keeps its own history entry (the side pane).
 */
export function useBackLayer({ open, defaultOpen, onOpenChange, backCloses = true, mayClose }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void; backCloses?: boolean | (() => boolean); /** Asked before Back closes it; false keeps it open (it then asks about unsaved work itself). */ mayClose?: () => boolean }) {
  const [own, setOwn] = useState(defaultOpen ?? false), value = open ?? own;
  const change = useCallback((next: boolean) => { if (open === undefined) setOwn(next); onOpenChange?.(next); }, [open, onOpenChange]);
  const latest = useRef(change), joins = useRef(backCloses), ask = useRef(mayClose);
  useEffect(() => { latest.current = change; joins.current = backCloses; ask.current = mayClose; });
  useEffect(() => {
    const join = joins.current;
    if (!value || !(typeof join === "function" ? join() : join)) return;
    return backLayers().open(() => { if (ask.current?.() !== false) latest.current(false); });
  }, [value]);
  return { open: value, onOpenChange: change };
}
