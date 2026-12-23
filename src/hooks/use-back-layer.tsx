/**
 * Harvest-owned: "the device's Back closes what is on top" for a screen full of drawers. Inside a `BackLayers` the shared Sheet, Dialog, AlertDialog and
 * DropdownMenu report themselves while open, so nothing has to be listed: one Back closes the last one opened, and when nothing is open Back leaves the
 * screen. Outside a `BackLayers` none of this does anything. One history entry stands for "something is open".
 */
"use client";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

type Layers = { add: (id: string, close: () => void) => () => void };
const Context = createContext<Layers | null>(null);
const marker = "harvestLayer";
/** The marker is a number per entry, so an entry left over from before a reload is told apart from the one in use. */
let numbered = 0;
/** The browser's own name for the current history entry: it stays when the router rewrites the entry's state, which drops any marker of ours. */
const entry = () => (window as unknown as { navigation?: { currentEntry?: { key: string } | null } }).navigation?.currentEntry?.key ?? null;

export function BackLayers({ children }: { children: ReactNode }) {
  const outer = useContext(Context);
  const [layers] = useState(() => {
    const stack: { id: string; close: () => void }[] = [];
    let pushed = false, key: string | null = null, mine = 0, returning = false, leaving = false, timer: ReturnType<typeof setTimeout> | undefined;
    const onIt = () => key ? entry() === key : window.history.state?.[marker] === mine;
    /** An entry of ours with nothing open for it (a reload with a drawer open, or a drawer that went while the person was elsewhere) is stepped over. */
    const stale = () => !pushed && !stack.length && Boolean(window.history.state?.[marker]);
    const skip = () => { returning = true; window.history.back(); };
    /** Deferred, so one drawer closing as the next opens is no change at all. */
    const later = () => { clearTimeout(timer); timer = setTimeout(sync, 0); };
    function sync() {
      if (returning) return;
      if (stack.length && !pushed) { pushed = true; mine = ++numbered + Date.now(); window.history.pushState({ ...window.history.state, [marker]: mine }, ""); key = entry(); }
      else if (!stack.length && pushed) {
        pushed = false;
        // Closed on screen: its entry goes too, unless a link is taking the person elsewhere.
        if (!leaving && onIt()) { returning = true; window.history.back(); }
      }
    }
    return {
      add(id: string, close: () => void) {
        stack.push({ id, close }); later();
        return () => { const at = stack.findIndex((item) => item.id === id); if (at >= 0) stack.splice(at, 1); later(); };
      },
      listen() {
        const back = () => {
          if (returning) { returning = false; later(); return; }
          if (stale()) { skip(); return; }
          // Still on our own entry (returning to it from a later page) closes nothing.
          if (!pushed || onIt()) return;
          pushed = false;
          stack.at(-1)?.close();
          // What is still open under it keeps its own step back.
          clearTimeout(timer); timer = setTimeout(sync, 50);
        };
        const click = (event: MouseEvent) => {
          const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
          if (link && !link.hasAttribute("download") && link.getAttribute("target") !== "_blank") { leaving = true; setTimeout(() => { leaving = false; }, 1500); }
        };
        window.addEventListener("popstate", back); document.addEventListener("click", click, true);
        // Deferred, so anything that opens with the screen has reported itself first.
        const arrived = setTimeout(() => { if (stale() && !returning) skip(); }, 0);
        return () => { clearTimeout(arrived); window.removeEventListener("popstate", back); document.removeEventListener("click", click, true); };
      },
    };
  });
  useEffect(() => outer ? undefined : layers.listen(), [outer, layers]);
  // One set of layers per screen: an inner provider hands its children to the outer one.
  return <Context.Provider value={outer ?? layers}>{children}</Context.Provider>;
}

/** Reports something open (and how to close it) to the screen's layers. */
export function useBackLayer(open: boolean, close: () => void) {
  const layers = useContext(Context), id = useId(), latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => open && layers ? layers.add(id, () => latest.current()) : undefined, [open, layers, id]);
}

/** For a Radix root (dialog, sheet, menu): the same open state it would keep itself, reported as a layer. */
export function useLayeredOpen(props: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void }) {
  const [own, setOwn] = useState(props.defaultOpen ?? false);
  const open = props.open ?? own;
  const onOpenChange = (next: boolean) => { if (props.open === undefined) setOwn(next); props.onOpenChange?.(next); };
  useBackLayer(open, () => onOpenChange(false));
  return { open, onOpenChange };
}
