"use client";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useParams, usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { MAX_METRICS_PER_REPORT, WEB_VITALS_PATH, deviceClass, navigationTypes, rateMetric, routePattern, webVitalNames, type WebVitalMetric, type WebVitalsReport } from "@/lib/web-vitals";

type NavStart = { at: number; url: string; type: string };
type Params = Record<string, string | string[] | undefined>;
type ReportedMetric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];
const navigationType = (value: string | undefined) => (navigationTypes as readonly string[]).includes(value ?? "") ? value as WebVitalMetric["navigation"] : undefined;

/**
 * Phase 8 speed measurement (off unless HARVEST_WEB_VITALS=enabled; the root layout renders it only then). Collects LCP, INP, CLS, FCP and
 * TTFB where the browser supports them, plus NAV (an in-app page change, from the click to the new page's first paint), and sends them in
 * small batches to Harvest's own /api/vitals when the page is hidden or after 20 metrics. Each metric carries only its route pattern.
 */
export function WebVitalsReporter({ version }: { version: string }) {
  const pathname = usePathname(), params = useParams() as Params;
  const queue = useRef<WebVitalMetric[]>([]);
  const route = useRef("/");
  const pattern = routePattern(pathname, params);
  useLayoutEffect(() => { route.current = pattern; }, [pattern]);

  const flush = useCallback(() => {
    const metrics = queue.current.splice(0, MAX_METRICS_PER_REPORT);
    if (!metrics.length) return;
    const report: WebVitalsReport = { device: deviceClass(window.innerWidth), version, metrics };
    const body = JSON.stringify(report);
    try {
      const sent = typeof navigator.sendBeacon === "function" && navigator.sendBeacon(WEB_VITALS_PATH, new Blob([body], { type: "application/json" }));
      if (!sent) void fetch(WEB_VITALS_PATH, { method: "POST", body, keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json" } }).catch(() => undefined);
    } catch { /* measurement must never break the page */ }
  }, [version]);
  const push = useCallback((metric: WebVitalMetric) => {
    queue.current.push(metric);
    if (queue.current.length >= 20) flush();
  }, [flush]);

  // A stable callback (the hook subscribes again whenever its reference changes). The metric is filed under the route open when it is reported.
  const report = useCallback((metric: ReportedMetric) => {
    if (!(webVitalNames as readonly string[]).includes(metric.name) || metric.name === "NAV") return;
    const name = metric.name as WebVitalMetric["name"], precision = name === "CLS" ? 1000 : 1;
    push({ name, value: Math.round(metric.value * precision) / precision, rating: metric.rating, route: route.current, navigation: navigationType(metric.navigationType) });
  }, [push]);
  useReportWebVitals(report);

  // NAV: the page change started in instrumentation-client.ts; once the new path has rendered, wait for the next frame to be painted.
  useEffect(() => {
    const holder = window as Window & { __harvestNavStart?: NavStart };
    const start = holder.__harvestNavStart;
    if (!start) return;
    let target: string;
    try { target = new URL(start.url, window.location.href).pathname; } catch { return; }
    if (target !== pathname) return;
    holder.__harvestNavStart = undefined;
    const at = route.current;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const value = Math.round(performance.now() - start.at);
        push({ name: "NAV", value, rating: rateMetric("NAV", value), route: at, navigation: navigationType(start.type) });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, push]);

  useEffect(() => {
    const send = flush;
    const hidden = () => { if (document.visibilityState === "hidden") send(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", send);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", send); };
  }, [flush]);
  return null;
}
