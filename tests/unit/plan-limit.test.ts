import { describe, expect, it, vi } from "vitest";
import { installPlanLimitObserver, isSameOriginApiRequest, planLimitEvent, planLimitFromBody, type PlanLimitRefusal } from "../../src/lib/plan-limit";
import { usageMeters, percentUsed, storageUnit, isNotIncluded } from "../../src/lib/plan-usage";
import { GB, MB } from "../../src/lib/plan-catalog";

const refusal = { error: "Your ministry’s plan allows 100 people.", details: { reason: "plan_limit", meter: "contacts", limit: 100 } };
const base = "https://app.example.test/workspaces/t/crm/people";

describe("reading a plan-limit refusal", () => {
  it("reads the meter and its limit from the refusal the server sends", () => {
    expect(planLimitFromBody(refusal)).toEqual({ meter: "contacts", limit: 100 });
  });
  it("reads a paid-only plan_feature meter refusal as limit 0", () => {
    expect(planLimitFromBody({ error: "x", details: { reason: "plan_feature", meter: "socialAccounts" } }))
      .toEqual({ meter: "socialAccounts", limit: 0, reason: "plan_feature" });
  });
  it("ignores a non-meter feature refusal, a body without details and an unknown meter or limit", () => {
    expect(planLimitFromBody({ error: "x", details: { reason: "plan_feature", feature: "customRoles" } })).toBeNull();
    expect(planLimitFromBody({ error: "x", details: { reason: "plan_feature", meter: "notAMeter" } })).toBeNull();
    expect(planLimitFromBody({ error: "x" })).toBeNull();
    expect(planLimitFromBody(null)).toBeNull();
    expect(planLimitFromBody("plan_limit")).toBeNull();
    expect(planLimitFromBody({ details: { reason: "plan_limit", meter: "notAMeter", limit: 1 } })).toBeNull();
    expect(planLimitFromBody({ details: { reason: "plan_limit", meter: "contacts", limit: "100" } })).toBeNull();
    expect(planLimitFromBody({ details: { reason: "plan_limit", meter: "contacts", limit: 1.5 } })).toBeNull();
  });
});

describe("same-origin API requests", () => {
  it("accepts a same-origin API path, relative or absolute, string or Request", () => {
    expect(isSameOriginApiRequest("/api/workspaces/t/contacts", base)).toBe(true);
    expect(isSameOriginApiRequest(new URL("https://app.example.test/api/workspaces/t/contacts"), base)).toBe(true);
    expect(isSameOriginApiRequest(new Request("https://app.example.test/api/workspaces/t/contacts", { method: "POST" }), base)).toBe(true);
  });
  it("refuses another origin and any path outside /api/", () => {
    expect(isSameOriginApiRequest("https://other.example.test/api/workspaces/t/contacts", base)).toBe(false);
    expect(isSameOriginApiRequest("/workspaces/t/contacts", base)).toBe(false);
    expect(isSameOriginApiRequest("not a url at all", "not a base")).toBe(false);
  });
});

describe("the one shared observer", () => {
  function fakeWindow(respond: () => Response) {
    const target = Object.assign(new EventTarget(), { location: { href: base }, fetch: vi.fn(async () => respond()) });
    return target as unknown as Window & { fetch: ReturnType<typeof vi.fn> };
  }
  const listen = (target: EventTarget) => {
    const seen: PlanLimitRefusal[] = [];
    target.addEventListener(planLimitEvent, (event) => seen.push((event as CustomEvent<PlanLimitRefusal>).detail));
    return seen;
  };

  it("announces a plan-limit 403 from an API call and hands the caller the same response", async () => {
    const target = fakeWindow(() => new Response(JSON.stringify(refusal), { status: 403, headers: { "content-type": "application/json" } }));
    installPlanLimitObserver(target);
    const seen = listen(target);
    const response = await target.fetch("/api/workspaces/t/contacts", { method: "POST" });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(refusal);
    await vi.waitFor(() => expect(seen).toEqual([{ meter: "contacts", limit: 100 }]));
  });

  it("leaves every other response alone: a success, another 403 and a non-API path", async () => {
    const other = { error: "No", details: { reason: "permission_denied" } };
    let next = new Response("{}", { status: 200 });
    const target = fakeWindow(() => next);
    installPlanLimitObserver(target);
    const seen = listen(target);
    await target.fetch("/api/workspaces/t/contacts");
    next = new Response(JSON.stringify(other), { status: 403 });
    await target.fetch("/api/workspaces/t/contacts");
    next = new Response(JSON.stringify(refusal), { status: 403 });
    await target.fetch("/workspaces/t/contacts");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen).toEqual([]);
  });

  it("installs once, so a second call does not announce a refusal twice", async () => {
    const target = fakeWindow(() => new Response(JSON.stringify(refusal), { status: 403 }));
    installPlanLimitObserver(target);
    installPlanLimitObserver(target);
    const seen = listen(target);
    await target.fetch("/api/workspaces/t/contacts");
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(seen).toHaveLength(1);
  });
});

describe("usage arithmetic for the screens", () => {
  it("caps the bar at 100% but keeps a count over its limit", () => {
    expect(percentUsed(81, 100)).toBe(81);
    expect(percentUsed(120, 100)).toBe(100);
    expect(percentUsed(3, 0)).toBe(0);
  });
  it("shows storage in GB from one GB, otherwise MB", () => {
    expect(storageUnit(10 * GB)).toEqual({ unit: "gb", value: 10 });
    expect(storageUnit(500 * MB)).toEqual({ unit: "mb", value: 500 });
    expect(storageUnit(GB + 50 * MB)).toEqual({ unit: "gb", value: 1.1 });
  });
  it("treats a zero limit as not included, not as full", () => {
    expect(isNotIncluded({ meter: "automations", used: 0, limit: 0, state: "full" })).toBe(true);
    expect(isNotIncluded({ meter: "contacts", used: 0, limit: 100, state: "ok" })).toBe(false);
  });
  it("lists every catalogue meter once", () => {
    expect(new Set(usageMeters).size).toBe(18);
  });
});
