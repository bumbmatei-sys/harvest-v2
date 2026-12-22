/**
 * Whether the page in view was reached by Back or Forward (U01-09). The History API tells us at `popstate`; a screen that mounts a moment later asks here, so
 * a list restores its filters on a return and not on a fresh visit by a link. A full page load asks the browser's own navigation type instead.
 */
const WINDOW_MS = 3000;
let at = Number.NEGATIVE_INFINITY;
let spent = false;
export const markTraversal = () => { at = performance.now(); };
/** The screen itself moved on (Next, a chapter picked): what follows is no longer the return, however soon it is. */
export const clearTraversal = () => { at = Number.NEGATIVE_INFINITY; spent = true; };
export function justTraversed() {
  if (performance.now() - at < WINDOW_MS) return true;
  if (spent) return false;
  const entry = typeof performance !== "undefined" ? performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined : undefined;
  return entry?.type === "back_forward" && performance.now() < WINDOW_MS * 2;
}
