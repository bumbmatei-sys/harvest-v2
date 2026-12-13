import { z } from "zod";

/**
 * Phase 8 speed measurement: real-user timings sent to Harvest's own endpoint (POST /api/vitals), never to a third party.
 * A report carries only the metric, its value, the route pattern (ids replaced by their parameter names), a device class from the
 * viewport width and the app version. No user, ministry, IP, query string or user agent is sent or kept.
 */
export const WEB_VITALS_PATH = "/api/vitals";
/** The five Web Vitals, plus NAV: Harvest's own timing of an in-app page change (click to the new page painted). */
export const webVitalNames = ["LCP", "INP", "CLS", "FCP", "TTFB", "NAV"] as const;
export type WebVitalName = typeof webVitalNames[number];
export const deviceClasses = ["phone", "tablet", "desktop"] as const;
export type DeviceClass = typeof deviceClasses[number];
export const navigationTypes = ["navigate", "reload", "back-forward", "back-forward-cache", "prerender", "restore", "soft-navigation", "push", "replace", "traverse"] as const;
export const MAX_METRICS_PER_REPORT = 24;
export const MAX_REPORT_BYTES = 8 * 1024;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
// Anything that still looks like an identifier after the route parameters were named: long digit runs and long opaque tokens.
const OPAQUE_SEGMENT = /^(?:\d{3,}|[A-Za-z0-9_-]{20,})$/;
const ROUTE = /^\/[A-Za-z0-9/_\-[\].]*$/;

/** Phone below 768px, tablet below 1024px (the app's lg breakpoint), desktop above. Viewport width only, no user agent. */
export function deviceClass(viewportWidth: number): DeviceClass {
  if (!Number.isFinite(viewportWidth) || viewportWidth < 768) return "phone";
  return viewportWidth < 1024 ? "tablet" : "desktop";
}

/**
 * The route pattern of a path: each dynamic parameter's value becomes `[name]` (e.g. `/workspaces/[tenantId]/crm`), and any UUID,
 * long number or long opaque segment left over becomes `[id]`, so no ministry, person or record id can leave the browser.
 */
export function routePattern(pathname: string, params: Record<string, string | string[] | undefined> = {}): string {
  const path = (pathname.split(/[?#]/)[0] || "/").slice(0, 300);
  const names = new Map<string, string>();
  for (const [name, value] of Object.entries(params)) {
    for (const part of Array.isArray(value) ? value : value === undefined ? [] : [value]) if (part) names.set(part, name);
  }
  const segments = path.split("/").map((segment) => {
    if (!segment) return segment;
    let decoded = segment;
    try { decoded = decodeURIComponent(segment); } catch { /* keep the raw segment */ }
    const name = names.get(decoded) ?? names.get(segment);
    if (name) return `[${name}]`;
    if (UUID.test(decoded) || OPAQUE_SEGMENT.test(decoded)) return "[id]";
    return /^[A-Za-z0-9_.-]+$/.test(decoded) ? decoded : "[id]";
  });
  const route = segments.join("/") || "/";
  return route.slice(0, 160);
}

const metric = z.object({
  name: z.enum(webVitalNames),
  // Milliseconds, or the unitless CLS score. Anything past ten minutes is a broken clock, not a slow page.
  value: z.number().finite().min(0).max(600_000),
  rating: z.enum(["good", "needs-improvement", "poor"]).optional(),
  route: z.string().max(160).regex(ROUTE),
  navigation: z.enum(navigationTypes).optional(),
}).strict();

export const webVitalsReport = z.object({
  device: z.enum(deviceClasses),
  version: z.string().max(40).regex(/^[A-Za-z0-9._-]+$/),
  metrics: z.array(metric).min(1).max(MAX_METRICS_PER_REPORT),
}).strict();
export type WebVitalsReport = z.infer<typeof webVitalsReport>;
export type WebVitalMetric = WebVitalsReport["metrics"][number];

/** Google's published thresholds for the five Web Vitals; NAV uses the INP-style 200ms / 1s split for "feels instant" vs "feels slow". */
const thresholds: Record<WebVitalName, readonly [number, number]> = {
  LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25], FCP: [1800, 3000], TTFB: [800, 1800], NAV: [200, 1000],
};
export function rateMetric(name: WebVitalName, value: number): NonNullable<WebVitalMetric["rating"]> {
  const [good, poor] = thresholds[name];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}
