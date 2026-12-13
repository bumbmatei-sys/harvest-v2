import { describe, expect, it } from "vitest";
import { MAX_REPORT_BYTES, deviceClass, rateMetric, routePattern, webVitalsReport } from "@/lib/web-vitals";
import { appVersion, receiveWebVitals, webVitalsEnabled } from "@/server/web-vitals";

const tenant = "3f2b8c1e-9d4a-4c5b-8e7f-1a2b3c4d5e6f", draft = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const on = { HARVEST_WEB_VITALS: "enabled" };
const report = (metrics: unknown[] = [{ name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate" }]) =>
  ({ device: "phone", version: "abc123", metrics });
const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://127.0.0.1/api/vitals", { method: "POST", body, headers });

describe("route patterns never carry ids", () => {
  it("names each dynamic parameter", () => {
    expect(routePattern(`/workspaces/${tenant}/campaigns/drafts/${draft}`, { tenantId: tenant, draftId: draft }))
      .toBe("/workspaces/[tenantId]/campaigns/drafts/[draftId]");
    expect(routePattern("/creators/avery-sample", { slug: "avery-sample" })).toBe("/creators/[slug]");
    expect(routePattern("/docs/a/b", { path: ["a", "b"] })).toBe("/docs/[path]/[path]");
  });
  it("replaces leftover UUIDs, long numbers and opaque tokens", () => {
    expect(routePattern(`/workspaces/${tenant}/crm`)).toBe("/workspaces/[id]/crm");
    expect(routePattern("/invitations/accept/9xQ2_kLmN0pRsTuVwXyZ12345")).toBe("/invitations/accept/[id]");
    expect(routePattern("/give/12345")).toBe("/give/[id]");
    expect(routePattern("/workspaces/a%20b")).toBe("/workspaces/[id]");
  });
  it("drops the query string and fragment", () => {
    expect(routePattern("/workspaces?email=someone@example.invalid#top")).toBe("/workspaces");
    expect(routePattern("")).toBe("/");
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
    expect(webVitalsReport.safeParse(report([{ name: "LCP", value: 1, route: "/x", email: "a@b.c" }])).success).toBe(false);
  });
  it("refuses unknown metrics, raw ids in odd shapes, bad values and too many metrics", () => {
    expect(webVitalsReport.safeParse(report([{ name: "FID", value: 1, route: "/x" }])).success).toBe(false);
    expect(webVitalsReport.safeParse(report([{ name: "LCP", value: -1, route: "/x" }])).success).toBe(false);
    expect(webVitalsReport.safeParse(report([{ name: "LCP", value: 1, route: "/x?email=a@b.c" }])).success).toBe(false);
    expect(webVitalsReport.safeParse(report(Array.from({ length: 25 }, () => ({ name: "CLS", value: 0.01, route: "/x" })))).success).toBe(false);
  });
});

describe("POST /api/vitals", () => {
  it("is off unless switched on", async () => {
    expect(webVitalsEnabled({})).toBe(false);
    expect((await receiveWebVitals(post(JSON.stringify(report())), {})).status).toBe(404);
  });
  it("logs one line per metric with only the allowed fields", async () => {
    const lines: Record<string, unknown>[] = [];
    const response = await receiveWebVitals(post(JSON.stringify(report([
      { name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate" },
      { name: "NAV", value: 2900, rating: "poor", route: "/workspaces/[tenantId]/campaigns", navigation: "push" },
    ]))), on, (line) => lines.push(line));
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(lines).toEqual([
      { event: "web_vital", name: "LCP", value: 2310, rating: "good", route: "/workspaces/[tenantId]/crm", navigation: "navigate", device: "phone", version: "abc123" },
      { event: "web_vital", name: "NAV", value: 2900, rating: "poor", route: "/workspaces/[tenantId]/campaigns", navigation: "push", device: "phone", version: "abc123" },
    ]);
  });
  it("accepts a beacon sent as text/plain", async () => {
    expect((await receiveWebVitals(post(JSON.stringify(report()), { "content-type": "text/plain;charset=UTF-8" }), on, () => undefined)).status).toBe(204);
  });
  it("refuses other content types, bad JSON, invalid reports and oversized bodies without logging", async () => {
    const lines: unknown[] = [];
    const log = (line: unknown) => lines.push(line);
    expect((await receiveWebVitals(post("x", { "content-type": "application/x-www-form-urlencoded" }), on, log)).status).toBe(415);
    expect((await receiveWebVitals(post("{"), on, log)).status).toBe(400);
    expect((await receiveWebVitals(post(JSON.stringify({ ...report(), ip: "10.0.0.1" })), on, log)).status).toBe(400);
    expect((await receiveWebVitals(post(JSON.stringify(report()) + " ".repeat(MAX_REPORT_BYTES)), on, log)).status).toBe(413);
    expect((await receiveWebVitals(new Request("http://127.0.0.1/api/vitals", { method: "GET" }), on, log)).status).toBe(405);
    expect(lines).toEqual([]);
  });
});

describe("app version", () => {
  it("passes a safe build name through and falls back to dev", () => {
    expect(appVersion({ NEXT_PUBLIC_HARVEST_APP_VERSION: "1d274a4f0c2b" })).toBe("1d274a4f0c2b");
    expect(appVersion({ NEXT_PUBLIC_HARVEST_APP_VERSION: "<script>" })).toBe("dev");
    expect(appVersion({})).toBe("dev");
  });
});
