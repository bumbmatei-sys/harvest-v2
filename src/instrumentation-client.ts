import { NAVIGATION_EVENT } from "@/lib/route-pending";

// Tells the route outline (src/components/route-skeleton.tsx) that a page change started, and for the Phase 8 speed measurement marks when an in-app page change starts, so the Web Vitals reporter (src/components/web-vitals-reporter.tsx)
// can time it to the new page's first paint. The measurement is only a timestamp in memory; nothing is sent unless the reporter is switched on.
export function onRouterTransitionStart(url: string, navigationType: "push" | "replace" | "traverse") {
  try {
    window.dispatchEvent(new CustomEvent(NAVIGATION_EVENT, { detail: { url, type: navigationType } }));
  } catch { /* an outline must never break navigation */ }
  try {
    (window as Window & { __harvestNavStart?: { at: number; url: string; type: string } }).__harvestNavStart = { at: performance.now(), url, type: navigationType };
  } catch { /* measurement must never break navigation */ }
}
