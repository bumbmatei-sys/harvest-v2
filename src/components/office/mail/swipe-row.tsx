/** Harvest-owned: swipe a list row on a touch screen. Every swipe action is also reachable without swiping. */
"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type SwipeAction = { label: string; icon: React.ReactNode; run: () => void; className: string };
const threshold = 90;

export function SwipeRow({ left, right, onHold, children }: { /** Shown when the row is pushed to the left. */ left?: SwipeAction; right?: SwipeAction; /** A press held still on a touch screen. */ onHold?: () => void; children: React.ReactNode }) {
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; on: boolean | null } | null>(null), swiped = useRef(false);
  const held = useRef<ReturnType<typeof setTimeout>>(undefined), release = () => clearTimeout(held.current);
  // The release after a hold must not open the row as well.
  const hold = () => { if (onHold) held.current = setTimeout(() => { start.current = null; swiped.current = true; setOffset(0); onHold(); }, 500); };
  useEffect(() => () => clearTimeout(held.current), []);
  const end = () => {
    release();
    const at = offset; start.current = null; setOffset(0);
    if (at <= -threshold) left?.run(); else if (at >= threshold) right?.run();
  };
  const action = offset < 0 ? left : right;
  return <div className="relative overflow-hidden" data-testid="swipe-row"
    onPointerDown={(event) => { if (event.pointerType !== "mouse") { start.current = { x: event.clientX, y: event.clientY, on: null }; swiped.current = false; hold(); } }}
    onContextMenu={(event) => { if (onHold) event.preventDefault(); }}
    onPointerMove={(event) => {
      const from = start.current; if (!from) return;
      const dx = event.clientX - from.x, dy = event.clientY - from.y;
      // Decide once whether this is a sideways swipe or a scroll.
      if (from.on === null && Math.abs(dx) + Math.abs(dy) > 10) release();
      if (from.on === null && Math.abs(dx) + Math.abs(dy) > 10) from.on = Math.abs(dx) > Math.abs(dy);
      if (from.on) { swiped.current = true; setOffset(Math.max(left ? -150 : 0, Math.min(right ? 150 : 0, dx))); }
    }}
    onPointerUp={end} onPointerCancel={() => { release(); start.current = null; setOffset(0); }}
    onClickCapture={(event) => { if (swiped.current) { swiped.current = false; event.preventDefault(); event.stopPropagation(); } }}
    style={{ touchAction: "pan-y", WebkitTouchCallout: onHold ? "none" : undefined }}>
    {offset !== 0 && action && <div className={cn("absolute inset-0 flex items-center gap-2 px-6 text-sm font-semibold", offset < 0 ? "justify-end" : "justify-start", action.className)} aria-hidden="true">{action.icon}{action.label}</div>}
    <div className={cn("relative", offset !== 0 && "rounded-2xl bg-background shadow-soft")} style={{ transform: offset ? `translateX(${offset}px)` : undefined }}>{children}</div>
  </div>;
}
