import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";

// Data files: a per-account limit whose number the deployment sets, and no limit without it.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let user = "";
vi.mock("../../src/server/http", async (original) => ({ ...await original<typeof import("../../src/server/http")>(),
  verifyOrigin: () => undefined, verifiedUser: async () => user, verifiedSessionUser: async () => ({ id: user }) }));

// The files themselves are made up: this is about the count. `broken` makes every one of them fail as a missing permission would.
let broken = false;
const made = async () => {
  if (broken) throw new (await import("../../src/server/permissions")).AccessError(403, "no");
  return { fileName: "a.csv", body: "a", filename: "a.md", mime: "text/markdown" };
};
vi.mock("../../src/server/crm-export", () => ({ exportRecords: () => made() }));
vi.mock("../../src/server/crm-reports-export", () => ({ exportCrmReportTable: () => made() }));
vi.mock("../../src/server/crm-imports", () => ({ importReport: () => made() }));
vi.mock("../../src/server/crm-rights-export", () => ({ exportContactForRequest: () => made(), contactExportFileName: () => "person.json" }));
vi.mock("../../src/server/crm-form-publication", () => ({ exportCrmFormAnswers: async () => (await made()).body, listCrmFormResponses: async () => ({}) }));
vi.mock("../../src/server/ministry-exports", () => ({ exportProjects: () => made(), exportEvents: () => made(), exportFormAnswers: () => made(), exportMeetings: () => made() }));
vi.mock("../../src/server/giving-export", () => ({ exportGifts: async () => (await made()).body, exportDonorYear: async () => (await made()).body }));
vi.mock("../../src/server/ministry-ledger", () => ({ exportMinistryLedger: async () => (await made()).body }));
vi.mock("../../src/server/docs-io", () => ({ exportDoc: () => made() }));
vi.mock("../../src/server/docs-mode", () => ({ docsEnabled: () => true }));

let f: Awaited<ReturnType<typeof testDatabase>>;
const ids = { tenantId: "00000000-0000-4000-8000-000000000001", importId: "00000000-0000-4000-8000-000000000002", requestId: "00000000-0000-4000-8000-000000000003",
  formId: "00000000-0000-4000-8000-000000000004", docId: "00000000-0000-4000-8000-000000000005", kind: "projects" };
type Handler = (request: Request, context: { params: Promise<typeof ids> }) => Promise<Response>;
const routes = [
  ["people and organizations", () => import("../../src/app/api/workspaces/[tenantId]/crm/export/route"), "GET", ""],
  ["report table", () => import("../../src/app/api/workspaces/[tenantId]/crm/reports/export/route"), "GET", ""],
  ["ministry files", () => import("../../src/app/api/workspaces/[tenantId]/exports/[kind]/route"), "GET", ""],
  ["import report", () => import("../../src/app/api/workspaces/[tenantId]/crm/imports/[importId]/report/route"), "GET", ""],
  ["rights request", () => import("../../src/app/api/workspaces/[tenantId]/rights-requests/[requestId]/export/route"), "POST", ""],
  ["form answers", () => import("../../src/app/api/workspaces/[tenantId]/crm/forms/[formId]/responses/route"), "GET", "?format=csv"],
  ["gifts", () => import("../../src/app/api/workspaces/[tenantId]/giving/gifts/export/route"), "GET", ""],
  ["gifts by donor", () => import("../../src/app/api/workspaces/[tenantId]/giving/donor-year-export/route"), "GET", ""],
  ["ledger", () => import("../../src/app/api/workspaces/[tenantId]/giving/ledger/export/route"), "GET", ""],
  ["document", () => import("../../src/app/api/workspaces/[tenantId]/docs/[docId]/export/route"), "GET", ""],
] as const;
const call = async ([, load, method, query]: (typeof routes)[number]) =>
  (((await load()) as unknown as Record<string, Handler>)[method])(new Request(`http://localhost:3000/x${query}`, { method }), { params: Promise.resolve(ids) });

beforeAll(async () => { f = await testDatabase(); }, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });
beforeEach(async () => {
  broken = false;
  await f.admin.query("delete from rate_limits where key like 'export:%'");
  vi.stubEnv("HARVEST_EXPORTS_PER_HOUR", "2");
});

describe.each(routes)("%s", (...route) => {
  it("answers as before up to the set number, then says when to try again, for that account only", async () => {
    user = "limit-a";
    for (let i = 0; i < 2; i++) expect((await call(route as (typeof routes)[number])).status).toBe(200);
    const refused = await call(route as (typeof routes)[number]);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeLessThanOrEqual(3600);
    expect(await refused.json()).toEqual({ error: "That is a lot of downloads for one hour. Try again in 60 minutes." });
    user = "limit-b";
    expect((await call(route as (typeof routes)[number])).status).not.toBe(429);
  });
});

const allowance = async () => (await import("../../src/app/api/account/export-allowance/route")).GET(new Request("http://localhost:3000/api/account/export-allowance"));

it("costs nothing when no file comes out, a refusal for lack of permission included", async () => {
  user = "limit-d"; broken = true;
  for (let i = 0; i < 5; i++) expect((await call(routes[0])).status).toBe(403);
  broken = false;
  expect((await call(routes[0])).status).toBe(200);
  expect((await call(routes[8])).status).toBe(200);
  expect((await call(routes[8])).status).toBe(429);
});

it("keeps no place for a request it refused, once the ones under way give theirs back", async () => {
  const { limitExport } = await import("../../src/server/export-limit");
  let fail!: () => void;
  const failing = new Promise<void>((resolve) => { fail = resolve; });
  const underWay = [1, 2].map(() => limitExport("limit-g", async () => { await failing; return new Response(null, { status: 500 }); }));
  // Both places are taken once their rows say so.
  await expect.poll(async () => (await f.admin.query("select count from rate_limits where key = 'export:limit-g'")).rows[0]?.count).toBe(2);
  const file = async () => new Response("a");
  expect((await limitExport("limit-g", file)).status).toBe(429);
  fail();
  await Promise.all(underWay);
  expect((await limitExport("limit-g", file)).status).toBe(200);
  expect((await limitExport("limit-g", file)).status).toBe(200);
  expect((await limitExport("limit-g", file)).status).toBe(429);
});

it("counts privacy requests apart from everything else", async () => {
  user = "limit-e";
  await call(routes[0]); await call(routes[0]);
  expect((await call(routes[0])).status).toBe(429);
  expect((await call(routes[4])).status).toBe(200);
  expect((await call(routes[4])).status).toBe(200);
  expect((await call(routes[4])).status).toBe(429);
});

it("answers a screen that asks before a download, without counting", async () => {
  user = "limit-f";
  for (let i = 0; i < 5; i++) expect((await allowance()).status).toBe(204);
  await call(routes[0]); await call(routes[0]);
  const refused = await allowance();
  expect(refused.status).toBe(429);
  expect((await refused.json()).error).toContain("Try again in 60 minutes.");
  await f.admin.query("update rate_limits set last_request = last_request - 3550000 where key = 'export:limit-f'");
  expect((await (await allowance()).json()).error).toContain("Try again in 1 minute.");
});

it("says in the log that a setting it cannot read does nothing", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  user = "limit-g"; vi.stubEnv("HARVEST_EXPORTS_PER_HOUR", "ten");
  expect((await call(routes[0])).status).toBe(200);
  expect(warn).toHaveBeenCalledWith("export_limit_unreadable", { setting: "HARVEST_EXPORTS_PER_HOUR" });
  warn.mockRestore();
});

it("counts one account's downloads together, and nothing without the setting", async () => {
  user = "limit-c";
  await call(routes[0]); await call(routes[6]);
  expect((await call(routes[8])).status).toBe(429);
  vi.stubEnv("HARVEST_EXPORTS_PER_HOUR", "");
  expect((await call(routes[8])).status).not.toBe(429);
});
