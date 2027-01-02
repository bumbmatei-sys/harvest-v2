"use client";
import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";

/** How many rows are drawn at first and added each time the end comes near. */
const step = 30;
/** Set once the app runs in the browser: from then on a screen opened inside the app may read what was remembered in its first drawing. */
let running = false;
const name = (key: string) => `harvest-drawn:${key}`;
function remembered(key: string) {
  if (!running) return step;
  try { return Math.max(step, Number(sessionStorage.getItem(name(key))) || step); } catch { return step; }
}

/**
 * Draws a long list as far as the person has come: `rows.slice(0, count)`, then `<div ref={more} />` after them. The rest is drawn before the end is reached,
 * all of it for printing and for Find in the page, and as many as before on Back (so the page is as long as it was and keeps its place). `key` names the list
 * with its filters.
 */
export function useDrawnRows(total: number, key: string) {
  const [drawn, setDrawn] = useState(() => ({ key, count: remembered(key) }));
  if (drawn.key !== key) setDrawn({ key, count: remembered(key) });
  const count = drawn.key === key ? drawn.count : step;
  useEffect(() => { running = true; }, []);
  useEffect(() => { try { sessionStorage.setItem(name(key), String(count)); } catch { /* A private window: Back starts from the top rows. */ } }, [key, count]);
  useEffect(() => {
    const all = () => setDrawn({ key, count: Number.MAX_SAFE_INTEGER });
    // Printing takes the page as it is at once, so the rows have to be there before this returns.
    const print = () => flushSync(all);
    const find = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") flushSync(all); };
    window.addEventListener("beforeprint", print);
    window.addEventListener("keydown", find, true);
    return () => { window.removeEventListener("beforeprint", print); window.removeEventListener("keydown", find, true); };
  }, [key]);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const more = useCallback((node: HTMLElement | null) => setEnd(node), []);
  useEffect(() => {
    if (!end || count >= total) return;
    if (typeof IntersectionObserver === "undefined") { const wait = setTimeout(() => setDrawn({ key, count: total })); return () => clearTimeout(wait); }
    // Watched anew after each addition, so it goes on while the end stays near.
    const watch = new IntersectionObserver((seen) => { if (seen.some((entry) => entry.isIntersecting)) setDrawn({ key, count: count + step }); }, { rootMargin: "800px 0px", scrollMargin: "800px 0px" } as IntersectionObserverInit);
    watch.observe(end);
    return () => watch.disconnect();
  }, [end, count, total, key]);
  return { count, more };
}
