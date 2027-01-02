import { publicAppRouterInstance } from "next/dist/client/components/app-router-instance";
import { guardRouter } from "./lib/new-version";

// Typed words survive a release (components/new-version.tsx).
guardRouter(publicAppRouterInstance as unknown as Parameters<typeof guardRouter>[0]);

// Phase 8 speed measurement: marks when an in-app page change starts, so the Web Vitals reporter (src/components/web-vitals-reporter.tsx)
// can time it to the new page's first paint. It only records a timestamp in memory; nothing is sent unless the reporter is switched on.
export function onRouterTransitionStart(url: string, navigationType: "push" | "replace" | "traverse") {
  try {
    (window as Window & { __harvestNavStart?: { at: number; url: string; type: string } }).__harvestNavStart = { at: performance.now(), url, type: navigationType };
  } catch { /* measurement must never break navigation */ }
}
