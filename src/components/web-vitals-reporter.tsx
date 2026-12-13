"use client";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useParams, usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { MAX_METRICS_PER_REPORT, WEB_VITALS_PATH, deviceClass, navigationTypes, rateMetric, routePattern, type WebVitalMetric, type WebVitalsReport } from "@/lib/web-vitals";

type NavStart = { at: number; url: string; type: string };
type Params = Record<string, string | string[] | undefined>;
type ReportedMetric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];
const vitalNames = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;
// On the server next/web-vitals is an empty module (next.config.ts browserOnlyPackages): its listeners only run in the browser anyway.
const useVitals: typeof useReportWebVitals = useReportWebVitals ?? (() => undefined);
const navigationType = (value: string | undefined) => (navigationTypes as readonly string[]).includes(value ?? "") ? value as WebVitalMetric["navigation"] : undefined;

/**
 * Phase 8 speed measurement (off unless HARVEST_WEB_VITALS=enabled; the root layout renders it only then). Sends, in small batches, to
 * Harvest's own /api/vitals when the page is hidden or after 20 metrics:
 * - LCP, FCP and TTFB of the page the visit started on, and INP and CLS for the whole visit, all filed under that landing route (Next's
 *   reporter gives INP and CLS once, for the visit). Browsers that support soft-navigation entries file those under their own route instead.
 * - NAV: an in-app page change, from the click (instrumentation-client.ts) to the first paint after the new path rendered. Where the page has a
 *   loading.tsx, that is its skeleton, not its content. Changes of the query string only, and changes while the tab was hidden, are not counted.
 * The request carries no cookie, and its referrer is only the site's origin, so the page address never reaches the server. The origin has to
 * stay: with "no-referrer" a browser sends `Origin: null` on a POST, and the app's same-origin rule (src/proxy.ts) then refuses the report.
 */
export function WebVitalsReporter({ version }: { version: string }) {
  const pathname = usePathname(), params = useParams() as Params;
  const queue = useRef<WebVitalMetric[]>([]);
  const route = useRef("/"), landing = useRef<string | null>(null), hiddenAt = useRef(-1);
  const pattern = routePattern(pathname, params);
  useLayoutEffect(() => { route.current = pattern; landing.current ??= pattern; }, [pattern]);

  const flush = useCallback(() => {
    const metrics = queue.current.splice(0, MAX_METRICS_PER_REPORT);
    if (!metrics.length) return;
    const report: WebVitalsReport = { device: deviceClass(window.innerWidth), version, metrics };
    try {
      void fetch(WEB_VITALS_PATH, { method: "POST", body: JSON.stringify(report), keepalive: true, credentials: "omit", referrerPolicy: "strict-origin",
        headers: { "content-type": "application/json" } }).catch(() => undefined);
    } catch { /* measurement must never break the page */ }
  }, [version]);
  const push = useCallback((metric: WebVitalMetric) => {
    queue.current.push(metric);
    if (queue.current.length >= 20) flush();
  }, [flush]);

  // A stable callback (the hook subscribes again whenever its reference changes).
  const report = useCallback((metric: ReportedMetric) => {
    if (!(vitalNames as readonly string[]).includes(metric.name)) return;
    const name = metric.name as WebVitalMetric["name"], precision = name === "CLS" ? 1000 : 1;
    const soft = metric.navigationType === "soft-navigation" && metric.navigationURL;
    let at = landing.current ?? route.current;
    if (soft) { try { at = routePattern(new URL(metric.navigationURL as string, window.location.href).pathname); } catch { /* keep the landing route */ } }
    push({ name, value: Math.round(metric.value * precision) / precision, rating: metric.rating, route: at, navigation: navigationType(metric.navigationType) });
  }, [push]);
  useVitals(report);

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
        // Frames stop while the tab is hidden: a change that crossed a hidden period would count the time away.
        if (hiddenAt.current >= start.at || document.visibilityState === "hidden") return;
        const value = Math.round(performance.now() - start.at);
        push({ name: "NAV", value, rating: rateMetric("NAV", value), route: at, navigation: navigationType(start.type) });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, push]);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") { hiddenAt.current = performance.now(); flush(); } };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", flush); };
  }, [flush]);
  return null;
}
