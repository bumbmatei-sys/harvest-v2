"use client";
import { useEffect, useState } from "react";

/** How far (px) the page must move in one direction before the controls change, and the top band where they always show. */
const STEP = 12, TOP = 48;

/** Pure rule, for tests: hide after scrolling down past the top band, show again after scrolling up or near the top. */
export function nextHidden(hidden: boolean, from: number, to: number): boolean {
  if (to <= TOP) return false;
  if (to - from >= STEP) return true;
  if (from - to >= STEP) return false;
  return hidden;
}

/**
 * Immersive reading (founder, 12 Dec 2026): scrolling down hides the reader's controls (the top row, the chapter pill and the tab bar), scrolling
 * up brings them back. While hidden, the page root carries `data-reader-immersive`; globals.css slides the phone dock away from it, and the reader
 * slides its own top row. Reduced motion keeps the hiding but drops the slide.
 *
 * TODO(hide-nav-on-scroll): when the shared phone-shell hook (branch claude/hide-nav-on-scroll) merges, return its state here and use its opt-in for
 * the page's own top and bottom controls, then remove the `data-reader-immersive` rule from globals.css. The reader only reads `hidden`.
 */
export function useImmersiveReading(enabled = true): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    // Phones only: desktop keeps its controls (the tab bar is a phone control and the top row sits in the column).
    const desktop = window.matchMedia("(min-width: 1024px)");
    let last = window.scrollY, frame = 0, current = false;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const now = window.scrollY, next = desktop.matches ? false : nextHidden(current, last, now);
        if (next !== current || Math.abs(now - last) >= STEP || now <= TOP) last = now;
        if (next !== current) { current = next; setHidden(next); }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    // Turned off (a sheet opened) or left: the controls come back, and the next scroll starts from shown.
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); setHidden(false); };
  }, [enabled]);
  const shown = enabled ? hidden : false;
  useEffect(() => {
    const root = document.documentElement;
    if (shown) root.dataset.readerImmersive = ""; else delete root.dataset.readerImmersive;
    return () => { delete root.dataset.readerImmersive; };
  }, [shown]);
  return shown;
}
