import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiMutationOriginError, requiresApiMutationOrigin } from "@/lib/api-mutation-origin";
import { MAX_REPORT_BYTES, WEB_VITALS_PATH, cleanRoute, deviceClass, knownRouteSegments, rateMetric, routePattern, webVitalMetric, webVitalsReport } from "@/lib/web-vitals";
import { appVersion, receiveWebVitals, webVitalsEnabled } from "@/server/web-vitals";

const tenant = "3f2b8c1e-9d4a-4c5b-8e7f-1a2b3c4d5e6f", draft = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const words = "workspaces,campaigns,drafts,crm,people,creators,communities,docs,invitations,accept,give,s";
const known = knownRouteSegments(words);
const on = { HARVEST_WEB_VITALS: "enabled" };
const report = (metrics: unknown[] = [{ name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate" }]) =>
  ({ device: "phone", version: "abc123", metrics });
const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://127.0.0.1/api/vitals", { method: "POST", body, headers });
afterEach(() => { vi.unstubAllEnvs(); });

describe("route patterns hold only route words and placeholders", () => {
  it("names each dynamic parameter and keeps fixed route words", () => {
    expect(routePattern(`/workspaces/${tenant}/campaigns/drafts/${draft}`, { tenantId: tenant, draftId: draft }, known))
      .toBe("/workspaces/[tenantId]/campaigns/drafts/[draftId]");
    expect(routePattern("/creators/avery-sample", { slug: "avery-sample" }, known)).toBe("/creators/[slug]");
  });
  it("collapses a catch-all parameter into one placeholder, whatever its depth", () => {
    expect(routePattern("/docs/a/b/c", { path: ["a", "b", "c"] }, known)).toBe("/docs/[path]");
    expect(routePattern("/docs/a%20b", { path: ["a b"] }, known)).toBe("/docs/[path]");
  });
  it("prefers a route word when a parameter value equals one", () => {
    expect(routePattern("/communities/communities", { slug: "communities" }, known)).toBe("/communities/communities");
  });
  it("turns any other segment into [other]: unmatched paths, names, short and long tokens, UUIDs", () => {
    expect(routePattern("/matei-bumb", {}, known)).toBe("/[other]");
    expect(routePattern("/communities/john.smith", {}, known)).toBe("/communities/[other]");
    expect(routePattern("/s/AbC12", {}, known)).toBe("/s/[other]");
    expect(routePattern(`/workspaces/${tenant}/crm`, {}, known)).toBe("/workspaces/[other]/crm");
    expect(routePattern("/give/12345", {}, known)).toBe("/give/[other]");
  });
  it("drops the query string and fragment, and caps the depth", () => {
    expect(routePattern("/workspaces?email=someone@example.invalid#top", {}, known)).toBe("/workspaces");
    expect(routePattern("", {}, known)).toBe("/");
    expect(routePattern("/crm/".repeat(20), {}, known).split("/").filter(Boolean)).toHaveLength(12);
  });
  it("knows no words outside a build, so everything reads [other]", () => {
    expect(routePattern("/workspaces/crm", {}, knownRouteSegments(""))).toBe("/[other]/[other]");
  });
  it("is checked again on the server", () => {
    expect(cleanRoute(`/workspaces/${tenant}/jane.doe.example.com/[tenantId]`, known)).toBe("/workspaces/[other]/[other]/[tenantId]");
    expect(cleanRoute("/workspaces/[tenantId]/[x y]", known)).toBe("/workspaces/[tenantId]/[other]");
  });
});

describe("device class and ratings", () => {
  it("uses viewport width only", () => {
    expect([deviceClass(390), deviceClass(820), deviceClass(1440), deviceClass(Number.NaN)]).toEqual(["phone", "tablet", "desktop", "phone"]);
  });
  it("rates against the published thresholds", () => {
    expect([rateMetric("LCP", 2500), rateMetric("LCP", 2501), rateMetric("LCP", 4001)]).toEqual(["good", "needs-improvement", "poor"]);
    expect([rateMetric("NAV", 150), rateMetric("NAV", 2400)]).toEqual(["good", "poor"]);
  });
});

describe("report schema", () => {
  it("accepts a valid report and refuses extra fields", () => {
    expect(webVitalsReport.safeParse(report()).success).toBe(true);
    expect(webVitalsReport.safeParse({ ...report(), userId: "u1" }).success).toBe(false);
    expect(webVitalMetric.safeParse({ name: "LCP", value: 1, route: "/x", email: "a@b.c" }).success).toBe(false);
  });
  it("refuses unknown metrics, bad values and too many metrics", () => {
    expect(webVitalMetric.safeParse({ name: "FID", value: 1, route: "/x" }).success).toBe(false);
    expect(webVitalMetric.safeParse({ name: "LCP", value: -1, route: "/x" }).success).toBe(false);
    expect(webVitalMetric.safeParse({ name: "NAV", value: 600_001, route: "/x" }).success).toBe(false);
    expect(webVitalsReport.safeParse(report(Array.from({ length: 25 }, () => ({ name: "CLS", value: 0.01, route: "/x" })))).success).toBe(false);
  });
});

describe("POST /api/vitals", () => {
  it("is off unless switched on", async () => {
    expect(webVitalsEnabled({})).toBe(false);
    expect((await receiveWebVitals(post(JSON.stringify(report())), {})).status).toBe(404);
  });
  it("logs one line per metric with only the allowed fields, re-checking each route", async () => {
    vi.stubEnv("NEXT_PUBLIC_HARVEST_ROUTE_SEGMENTS", words);
    const lines: Record<string, unknown>[] = [];
    const response = await receiveWebVitals(post(JSON.stringify(report([
      { name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate" },
      { name: "NAV", value: 2900, rating: "poor", route: `/workspaces/${tenant}/campaigns`, navigation: "push" },
    ]))), on, (line) => lines.push(line), "abc123");
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(lines).toEqual([
      { event: "web_vital", name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate", device: "phone", version: "abc123" },
      { event: "web_vital", name: "NAV", value: 2900, rating: "poor", route: "/workspaces/[other]/campaigns", navigation: "push", device: "phone", version: "abc123" },
    ]);
  });
  it("skips a malformed metric and keeps the rest of the batch", async () => {
    vi.stubEnv("NEXT_PUBLIC_HARVEST_ROUTE_SEGMENTS", words);
    const lines: Record<string, unknown>[] = [];
    const response = await receiveWebVitals(post(JSON.stringify(report([
      { name: "NAV", value: 900_000, route: "/workspaces" }, { name: "TTFB", value: 410, route: "/workspaces", extra: 1 }, { name: "TTFB", value: 410, route: "/workspaces" },
    ]))), on, (line) => lines.push(line));
    expect(response.status).toBe(204);
    expect(lines.map((line) => [line.name, line.value])).toEqual([["TTFB", 410]]);
  });
  it("logs the server's own build, not the version the browser sends", async () => {
    const lines: Record<string, unknown>[] = [];
    await receiveWebVitals(post(JSON.stringify({ ...report(), version: "anything-else" })), on, (line) => lines.push(line), "1d274a4f0c2b");
    expect(lines.map((line) => line.version)).toEqual(["1d274a4f0c2b"]);
  });
  it("accepts a report sent as text/plain", async () => {
    expect((await receiveWebVitals(post(JSON.stringify(report()), { "content-type": "text/plain;charset=UTF-8" }), on, () => undefined)).status).toBe(204);
  });
  it("refuses other content types, bad JSON, invalid envelopes, no valid metric and oversized bodies without logging", async () => {
    const lines: unknown[] = [];
    const log = (line: unknown) => lines.push(line);
    expect((await receiveWebVitals(post("x", { "content-type": "application/x-www-form-urlencoded" }), on, log)).status).toBe(415);
    expect((await receiveWebVitals(post("{"), on, log)).status).toBe(400);
    expect((await receiveWebVitals(post(JSON.stringify({ ...report(), ip: "10.0.0.1" })), on, log)).status).toBe(400);
    expect((await receiveWebVitals(post(JSON.stringify(report([{ name: "FID", value: 1, route: "/x" }]))), on, log)).status).toBe(400);
    expect((await receiveWebVitals(post(JSON.stringify(report()) + " ".repeat(MAX_REPORT_BYTES)), on, log)).status).toBe(413);
    expect((await receiveWebVitals(post("{}", { "content-type": "application/json", "content-length": String(MAX_REPORT_BYTES + 1) }), on, log)).status).toBe(413);
    expect((await receiveWebVitals(new Request("http://127.0.0.1/api/vitals", { method: "GET" }), on, log)).status).toBe(405);
    expect(lines).toEqual([]);
  });
});

describe("app version", () => {
  it("passes a safe build name through and falls back to dev", () => {
    expect(appVersion("1d274a4f0c2b")).toBe("1d274a4f0c2b");
    expect(appVersion("<script>")).toBe("dev");
    expect(appVersion(undefined)).toBe("dev");
  });
});

describe("browser reports pass the same-origin rule", () => {
  const origin = "https://staging.example";
  const from = (header: string) => new Request(`${origin}${WEB_VITALS_PATH}`, { method: "POST", body: "{}", headers: { origin: header } });
  it("refuses Origin: null, which a POST sent with no-referrer carries, and accepts the app's own origin", () => {
    expect(requiresApiMutationOrigin("POST", WEB_VITALS_PATH)).toBe(true);
    expect(apiMutationOriginError(from("null"), WEB_VITALS_PATH, origin)?.status).toBe(403);
    expect(apiMutationOriginError(from(origin), WEB_VITALS_PATH, origin)).toBeUndefined();
  });
  it("sends reports with a referrer policy that keeps the Origin header", () => {
    const source = readFileSync("src/components/web-vitals-reporter.tsx", "utf8");
    expect(source).toContain('referrerPolicy: "strict-origin"');
    expect(source).not.toContain('referrerPolicy: "no-referrer"');
  });
});
