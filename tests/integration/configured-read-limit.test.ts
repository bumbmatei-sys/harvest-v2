import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { throttleFeedRead } from "../../src/server/configured-read-limit";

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
  const rows = async () => (await f.admin.query("select key from rate_limits where key like 'set-read:%'")).rows.map((row) => String(row.key));

  it("counts all names it does not find together: one row however many are made up, ending in a refusal", async () => {
    vi.stubEnv("HARVEST_CALENDAR_FEED_READS_PER_MINUTE", "3");
    for (const letter of "abc") expect((await get(route(), file(letter), "192.0.2.3")).status).toBe(404);
    for (const letter of "defghij") await expectWait(await get(route(), file(letter), "192.0.2.3"));
    expect(await rows()).toHaveLength(1);
    expect((await get(route(), file("k"), "192.0.2.6")).status).toBe(404);
  });

  it("does not count a name that could not be a link", async () => {
    for (const name of ["a", `${"a".repeat(43)}.txt`, `${"a".repeat(5000)}.ics`]) {
      for (let i = 0; i < 3; i++) expect((await get(route(), { file: name }, "192.0.2.5")).status).toBe(404);
    }
    expect(await rows()).toEqual([]);
  });
});

describe("a calendar link that is found", () => {
  const read = async (ip: string, name: string, status = 200) => {
    const answer = vi.fn(async () => new Response("calendar", { status }));
    const response = await throttleFeedRead(request(ip), name, answer);
    return { response, read: answer.mock.calls.length };
  };

  it("is counted on its own, and is not read again once refused", async () => {
    for (let i = 0; i < 2; i++) expect((await read("192.0.2.7", file("a").file)).response.status).toBe(200);
    await expectWait((await read("192.0.2.7", file("a").file)).response);
    expect((await read("192.0.2.7", file("a").file)).read).toBe(0);
    expect((await read("192.0.2.7", file("b").file)).response.status).toBe(200);
    expect((await read("192.0.2.8", file("a").file)).response.status).toBe(200);
    expect((await f.admin.query("select count(*)::int n from rate_limits where key like $1", [`%${"a".repeat(43)}%`])).rows[0].n).toBe(0);
  });

  it("is not counted when the answer is a failure", async () => {
    for (let i = 0; i < 4; i++) expect((await read("192.0.2.9", file("c").file, 503)).response.status).toBe(503);
  });
});

it("says in the log which setting it could not read, never its value", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubEnv("HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE", "lots");
  expect((await get(pictures[0][1](), { slug: "nobody" }, "192.0.2.10")).status).toBe(404);
  expect(warn).toHaveBeenCalledWith("configured_read_limit_unreadable", { setting: "HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE" });
  expect(JSON.stringify(warn.mock.calls)).not.toContain("lots");
  warn.mockRestore();
});

describe("without the setting", () => {
  it.each(["", "0", "many"])("limits nothing and counts nothing (%j)", async (value) => {
    vi.stubEnv("HARVEST_PUBLIC_PICTURE_READS_PER_MINUTE", value);
    for (let i = 0; i < 5; i++) expect((await get(pictures[0][1](), { slug: "nobody" }, "192.0.2.4")).status).toBe(404);
    expect((await f.admin.query("select count(*)::int n from rate_limits where key like 'set-read:%'")).rows[0].n).toBe(0);
  });
});
