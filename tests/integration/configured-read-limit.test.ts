import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";

// Public pictures and calendar links: a per-visitor read limit whose number the deployment sets, and no limit without it.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));

let f: Awaited<ReturnType<typeof testDatabase>>;
const site = "http://localhost:3000";
const request = (ip: string) => new Request(site, { headers: { "x-forwarded-for": ip } });
type Get = (request: Request, context: { params: Promise<never> }) => Promise<Response>;
const get = async (route: Promise<{ GET: unknown }>, params: object, ip: string) => ((await route).GET as Get)(request(ip), { params: Promise.resolve(params) as Promise<never> });
const pictures = [
  ["community picture", () => import("../../src/app/communities/[slug]/picture/route"), { slug: "nobody" }],
  ["giving cover", () => import("../../src/app/give/[slug]/cover/route"), { slug: "nobody" }],
  ["product photo", () => import("../../src/app/api/catalog/[slug]/photo/route"), { slug: "nobody" }],
  ["product sample", () => import("../../src/app/api/catalog/[slug]/sample/[page]/route"), { slug: "nobody", page: "1" }],
] as const;
const feeds = [
  ["community calendar", () => import("../../src/app/api/feeds/communities/[file]/route")],
  ["social calendar", () => import("../../src/app/api/feeds/social/[file]/route")],
] as const;
const file = (letter: string) => ({ file: `${letter.repeat(43)}.ics` });

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
  vi.stubEnv("BETTER_AUTH_URL", site);
  f = await testDatabase();
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });
beforeEach(async () => {
  await f.admin.query("delete from rate_limits where key like 'set-read:%'");
  vi.stubEnv("HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE", "2");
  vi.stubEnv("HARVEST_CALENDAR_FEED_READS_PER_MINUTE", "2");
});

async function expectWait(response: Response) {
  expect(response.status).toBe(429);
  const seconds = Number(response.headers.get("retry-after"));
  expect(seconds).toBeGreaterThanOrEqual(1);
  expect(seconds).toBeLessThanOrEqual(60);
  expect(await response.json()).toEqual({ error: `Too many requests from this connection. Try again in ${seconds} seconds.` });
}

describe.each(pictures)("%s", (_name, route, params) => {
  it("answers as before up to the set number, then says when to try again, for that visitor only", async () => {
    for (let i = 0; i < 2; i++) expect((await get(route(), params, "192.0.2.1")).status).toBe(404);
    await expectWait(await get(route(), params, "192.0.2.1"));
    expect((await get(route(), params, "192.0.2.2")).status).toBe(404);
  });
});

describe.each(feeds)("%s", (_name, route) => {
  it("counts each link on its own, so one service reading many people's links is not held back", async () => {
    for (let i = 0; i < 2; i++) expect((await get(route(), file("a"), "192.0.2.3")).status).not.toBe(429);
    await expectWait(await get(route(), file("a"), "192.0.2.3"));
    expect((await get(route(), file("b"), "192.0.2.3")).status).not.toBe(429);
    expect((await f.admin.query("select count(*)::int n from rate_limits where key like $1", [`%${"a".repeat(43)}%`])).rows[0].n).toBe(0);
  });
});

describe.each(feeds)("%s, a name that is no link", (_name, route) => {
  it("is refused as before and leaves nothing counted", async () => {
    for (const name of ["a", `${"a".repeat(43)}.txt`, `${"a".repeat(5000)}.ics`]) {
      for (let i = 0; i < 3; i++) expect((await get(route(), { file: name }, "192.0.2.5")).status).toBe(404);
    }
    expect((await f.admin.query("select count(*)::int n from rate_limits where key like 'set-read:%'")).rows[0].n).toBe(0);
  });
});

describe("without the setting", () => {
  it.each(["", "0", "many"])("limits nothing and counts nothing (%j)", async (value) => {
    vi.stubEnv("HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE", value);
    for (let i = 0; i < 5; i++) expect((await get(pictures[0][1](), { slug: "nobody" }, "192.0.2.4")).status).toBe(404);
    expect((await f.admin.query("select count(*)::int n from rate_limits where key like 'set-read:%'")).rows[0].n).toBe(0);
  });
});
