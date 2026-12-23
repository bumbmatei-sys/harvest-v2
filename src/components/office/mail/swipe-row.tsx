/** Harvest-owned: swipe a list row on a touch screen. Every swipe action is also reachable without swiping. */
"use client";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type SwipeAction = { label: string; icon: React.ReactNode; run: () => void; className: string };
const threshold = 90;

export function SwipeRow({ left, right, children }: { /** Shown when the row is pushed to the left. */ left?: SwipeAction; right?: SwipeAction; children: React.ReactNode }) {
  const [offset, setOffset] = useState(0);
  const start = useRef<{ x: number; y: number; on: boolean | null } | null>(null), swiped = useRef(false);
  const end = () => {
    const at = offset; start.current = null; setOffset(0);
    if (at <= -threshold) left?.run(); else if (at >= threshold) right?.run();
  };
  const action = offset < 0 ? left : right;
  return <div className="relative overflow-hidden" data-testid="swipe-row"
    onPointerDown={(event) => { if (event.pointerType !== "mouse") { start.current = { x: event.clientX, y: event.clientY, on: null }; swiped.current = false; } }}
    onPointerMove={(event) => {
      const from = start.current; if (!from) return;
      const dx = event.clientX - from.x, dy = event.clientY - from.y;
      // Decide once whether this is a sideways swipe or a scroll.
      if (from.on === null && Math.abs(dx) + Math.abs(dy) > 10) from.on = Math.abs(dx) > Math.abs(dy);
      if (from.on) { swiped.current = true; setOffset(Math.max(left ? -150 : 0, Math.min(right ? 150 : 0, dx))); }
    }}
    onPointerUp={end} onPointerCancel={() => { start.current = null; setOffset(0); }}
    onClickCapture={(event) => { if (swiped.current) { swiped.current = false; event.preventDefault(); event.stopPropagation(); } }}
    style={{ touchAction: "pan-y" }}>
    {offset !== 0 && action && <div className={cn("absolute inset-0 flex items-center gap-2 px-6 text-sm font-semibold", offset < 0 ? "justify-end" : "justify-start", action.className)} aria-hidden="true">{action.icon}{action.label}</div>}
    <div className={cn("relative", offset !== 0 && "rounded-2xl bg-background shadow-soft")} style={{ transform: offset ? `translateX(${offset}px)` : undefined }}>{children}</div>
  </div>;
}
