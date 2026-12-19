/**
 * Whether the page in view was reached by Back or Forward (U01-09). The History API tells us at `popstate`; a screen that mounts a moment later asks here, so
 * a list restores its filters on a return and not on a fresh visit by a link. A full page load asks the browser's own navigation type instead.
 */
const WINDOW_MS = 3000;
let at = Number.NEGATIVE_INFINITY;
export const markTraversal = () => { at = performance.now(); };
export function justTraversed() {
  if (performance.now() - at < WINDOW_MS) return true;
  const entry = typeof performance !== "undefined" ? performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined : undefined;
  return entry?.type === "back_forward" && performance.now() < WINDOW_MS * 2;
}
