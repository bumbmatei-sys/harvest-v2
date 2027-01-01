import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";

// Data files: a per-account limit whose number the deployment sets, and no limit without it.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let user = "";
vi.mock("../../src/server/http", async (original) => ({ ...await original<typeof import("../../src/server/http")>(),
  verifyOrigin: () => undefined, verifiedUser: async () => user, verifiedSessionUser: async () => ({ id: user }) }));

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
  await f.admin.query("delete from rate_limits where key like 'export:%'");
  vi.stubEnv("HARVEST_EXPORTS_PER_HOUR", "2");
});

describe.each(routes)("%s", (...route) => {
  it("answers as before up to the set number, then says when to try again, for that account only", async () => {
    user = "limit-a";
    for (let i = 0; i < 2; i++) expect((await call(route as (typeof routes)[number])).status).not.toBe(429);
    const refused = await call(route as (typeof routes)[number]);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeLessThanOrEqual(3600);
    expect(await refused.json()).toEqual({ error: "That is a lot of downloads for one hour. Try again in 60 minutes." });
    user = "limit-b";
    expect((await call(route as (typeof routes)[number])).status).not.toBe(429);
  });
});

it("counts one account's downloads together, and nothing without the setting", async () => {
  user = "limit-c";
  await call(routes[0]); await call(routes[6]);
  expect((await call(routes[8])).status).toBe(429);
  vi.stubEnv("HARVEST_EXPORTS_PER_HOUR", "");
  expect((await call(routes[8])).status).not.toBe(429);
});
