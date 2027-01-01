import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
const { churchScope, discoverScope, publicReadLimits } = await import("../../src/server/public-read-limit");

// A link shared in a meeting is opened by everyone at once, often from one address.
const together = 500;

it("lets a whole room open one shared link from one address", () => {
  for (const scope of ["discover", "community-page", "community-beacon", "creator-page", "ministry-profile", "blog", "event-cover", "church-directory", "church-map"] as const)
    expect(publicReadLimits[scope], scope).toBeGreaterThanOrEqual(together);
});

it("tells a search from opening the page", () => {
  for (const query of ["", "type=course", "sort=newest&cursor=abc", "utm_source=x", "q=+"]) expect(discoverScope(new URLSearchParams(query)), query).toBe("discover");
  for (const query of ["q=hope", "category=other", "language=ro", "audience=youth", "free=0", "saved=1", "open=1", "when=week"]) expect(discoverScope(new URLSearchParams(query)), query).toBe("discover-search");
  expect(discoverScope({ q: ["hope"] })).toBe("discover-search");
});

it("tells a church search from opening the directory", () => {
  for (const body of [{}, { area: { west: 0, south: 0, east: 1, north: 1 } }, { point: { latitude: 1, longitude: 2 }, radiusKm: 5, name: null }, null, "x"])
    expect(churchScope(body), JSON.stringify(body)).toBe("church-directory");
  for (const body of [{ name: "hope" }, { serviceDay: 1 }, { denomination: "baptist" }, { accessibility: ["step_free"] }, new URLSearchParams("cityRegion=Cluj")])
    expect(churchScope(body), String(body)).toBe("church-directory-search");
});

it("never fails on a body of the wrong shape, which is not a search", () => {
  for (const name of [{ toString: null }, { a: 1 }, true, [], [{ toString: null }], null])
    expect(churchScope({ name }), JSON.stringify(name)).toBe("church-directory");
  expect(churchScope({ serviceDay: 0 })).toBe("church-directory-search");
});

it("gives the event picture, the heaviest of these reads, no more than other public files", () => {
  expect(publicReadLimits["event-cover"]).toBeLessThanOrEqual(publicReadLimits["public-file"]);
});
