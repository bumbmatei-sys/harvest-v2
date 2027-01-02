/** Harvest-owned: a long list draws its first screens only, and more as its end comes near. */
"use client";
import { useEffect, useState } from "react";

const step = 30;
// How far each view had been drawn, so that coming back finds the same rows and the same place. In memory only: a reload starts from the top.
const drawn = new Map<string, number>();

export function useRowsInView(view: string, total: number) {
  const [at, setAt] = useState(() => ({ view, count: drawn.get(view) ?? step }));
  if (at.view !== view) setAt({ view, count: drawn.get(view) ?? step });
  const count = at.view === view ? at.count : step;
  const [end, setEnd] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!end || count >= total) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      drawn.set(view, count + step);
      setAt({ view, count: count + step });
    }, { root: end.closest("#main-content"), rootMargin: "0px 0px 1200px 0px" });
    observer.observe(end);
    return () => observer.disconnect();
  }, [end, view, count, total]);
  /** `end` goes on an element after the last row, while rows are left. */
  return { count, end: count < total ? setEnd : null };
}
