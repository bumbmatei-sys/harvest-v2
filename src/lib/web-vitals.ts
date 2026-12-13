import { z } from "zod";

/**
 * Phase 8 speed measurement: real-user timings sent to Harvest's own endpoint (POST /api/vitals), never to a third party.
 * A report carries only the metric, its value, the route pattern, a device class from the viewport width and the app version.
 * Route patterns contain only `[parameter]` placeholders and the fixed folder names of src/app (listed at build time by next.config.ts),
 * so no id, slug, name or other value typed into an address can be reported; the server applies the same rule again.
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
const MAX_SEGMENTS = 12;

/** The fixed folder names of src/app, inlined at build time (next.config.ts). Empty outside a Next build, so every word reads [other]. */
export function knownRouteSegments(list: string | undefined = process.env.NEXT_PUBLIC_HARVEST_ROUTE_SEGMENTS): ReadonlySet<string> {
  return new Set((list ?? "").split(",").filter((word) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(word)));
}

/** Phone below 768px, tablet below 1024px (the app's lg breakpoint), desktop above. Viewport width only, no user agent. */
export function deviceClass(viewportWidth: number): DeviceClass {
  if (!Number.isFinite(viewportWidth) || viewportWidth < 768) return "phone";
  return viewportWidth < 1024 ? "tablet" : "desktop";
}

const PARAM = /^\[[A-Za-z][A-Za-z0-9_]{0,39}\]$/;

/**
 * The route pattern of a path. Each segment becomes one of: a fixed route word (from `known`), `[name]` when it is the value of the
 * route parameter `name`, or `[other]`. Repeats of one catch-all parameter collapse into one `[name]`. The query string and fragment are dropped.
 */
export function routePattern(pathname: string, params: Record<string, string | string[] | undefined> = {}, known: ReadonlySet<string> = knownRouteSegments()): string {
  const values = new Map<string, string>();
  for (const [name, value] of Object.entries(params)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)) continue;
    for (const part of Array.isArray(value) ? value : value === undefined ? [] : [value]) if (part) values.set(part, name);
  }
  const words: string[] = [];
  for (const segment of (pathname.split(/[?#]/)[0] ?? "").split("/").filter(Boolean).slice(0, MAX_SEGMENTS)) {
    let decoded = segment;
    try { decoded = decodeURIComponent(segment); } catch { /* keep the raw segment */ }
    const name = values.get(decoded) ?? values.get(segment);
    const word = known.has(decoded) ? decoded : name ? `[${name}]` : "[other]";
    if (word !== "[other]" && word.startsWith("[") && words[words.length - 1] === word) continue;
    words.push(word);
  }
  return `/${words.join("/")}`;
}

/** The server's own check of a reported route: any segment that is not a placeholder or a fixed route word becomes `[other]`. */
export function cleanRoute(route: string, known: ReadonlySet<string> = knownRouteSegments()): string {
  const words = route.split("/").filter(Boolean).slice(0, MAX_SEGMENTS).map((word) => PARAM.test(word) || known.has(word) ? word : "[other]");
  return `/${words.join("/")}`;
}

export const webVitalMetric = z.object({
  name: z.enum(webVitalNames),
  // Milliseconds, or the unitless CLS score. Anything past ten minutes is a broken clock, not a slow page.
  value: z.number().finite().min(0).max(600_000),
  rating: z.enum(["good", "needs-improvement", "poor"]).optional(),
  route: z.string().min(1).max(600).startsWith("/"),
  navigation: z.enum(navigationTypes).optional(),
}).strict();
export type WebVitalMetric = z.infer<typeof webVitalMetric>;

/** The batch envelope. Metrics are checked one by one on the server, so one bad metric does not drop the others. */
export const webVitalsReport = z.object({
  device: z.enum(deviceClasses),
  version: z.string().max(40).regex(/^[A-Za-z0-9._-]+$/),
  metrics: z.array(z.unknown()).min(1).max(MAX_METRICS_PER_REPORT),
}).strict();
export type WebVitalsReport = { device: DeviceClass; version: string; metrics: WebVitalMetric[] };

/** Google's published thresholds for the five Web Vitals; NAV uses the INP-style 200ms / 1s split for "feels instant" vs "feels slow". */
const thresholds: Record<WebVitalName, readonly [number, number]> = {
  LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25], FCP: [1800, 3000], TTFB: [800, 1800], NAV: [200, 1000],
};
export function rateMetric(name: WebVitalName, value: number): NonNullable<WebVitalMetric["rating"]> {
  const [good, poor] = thresholds[name];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}
