"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { backLayers } from "@/lib/back-layers";

/**
 * The open state of a sheet, dialog or menu, joined to the back button. Works controlled or not. `backCloses={false}` is for a surface that
 * already keeps its own history entry (the side pane).
 */
export function useBackLayer({ open, defaultOpen, onOpenChange, backCloses = true }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void; backCloses?: boolean | (() => boolean) }) {
  const [own, setOwn] = useState(defaultOpen ?? false), value = open ?? own;
  const change = useCallback((next: boolean) => { if (open === undefined) setOwn(next); onOpenChange?.(next); }, [open, onOpenChange]);
  const latest = useRef(change), joins = useRef(backCloses);
  useEffect(() => { latest.current = change; joins.current = backCloses; });
  useEffect(() => {
    const join = joins.current;
    if (!value || !(typeof join === "function" ? join() : join)) return;
    return backLayers().open(() => latest.current(false));
  }, [value]);
  return { open: value, onOpenChange: change };
}
