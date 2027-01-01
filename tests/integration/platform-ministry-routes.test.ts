import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";

// U01-01: the staff routes that carry a ministry id, called by another ministry's owner, the ministry's own owner and a signed-in stranger. None of
// them is Harvest staff, so each gets the neutral 404 and nothing changes; a staff admin reaches the same route, so the refusal is not vacuous.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let caller = "";
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => ({ api: { getSession: async () => ({ user: { id: caller, emailVerified: true }, session: { createdAt: new Date() } }) } }) }));
vi.mock("../../src/server/church-directory", async (original) => ({ ...await original<object>(), churchDirectoryListingEnabled: () => true }));

const origin = "http://localhost:3000";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const people = ["pmr-staff", "pmr-owner", "pmr-other", "pmr-stranger"];

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
  vi.stubEnv("BETTER_AUTH_URL", origin);
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "pmr-owner", "Fixture Church", "church")).tenantId;
  await saveMinistryProfile(f.db, "pmr-owner", tenant, { version: 0, published: true, fields: { name: { value: "Fixture Church", visibility: "public" } } });
  await setChurchDirectoryOptIn(f.db, "pmr-owner", tenant, { optedIn: true });
  await createWorkspace(f.db, "pmr-other", "Other Church", "church");
  await f.admin.query("select public.platform_staff_grant('pmr-staff', 'admin', 'ops@harvest')");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

const routes = [
  ["churches decision", "../../src/app/api/platform/churches/[tenantId]/decision/route", "POST", { decision: "dismiss_reports" }],
  ["churches verification", "../../src/app/api/platform/churches/[tenantId]/verification/route", "PUT", { verified: true }],
  ["discover standing", "../../src/app/api/platform/discover/ministries/[tenantId]/standing/route", "POST", { suspended: true, reason: "Synthetic" }],
  ["giving standing", "../../src/app/api/platform/giving/ministries/[tenantId]/standing/route", "POST", { hidden: true, reason: "Synthetic" }],
] as const;

it.each(routes)("%s answers Harvest staff only", async (_name, path, method, body) => {
  const route = await import(path) as Record<string, (request: Request, context: { params: Promise<{ tenantId: string }> }) => Promise<Response>>;
  const call = async (user: string) => {
    caller = user;
    return route[method](new Request(`${origin}/api`, { method, headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ tenantId: tenant }) });
  };
  const audits = async () => (await f.admin.query("select count(*)::int as n from platform_staff_audit")).rows[0].n as number;
  const before = await audits();
  for (const person of ["pmr-other", "pmr-owner", "pmr-stranger"]) expect((await call(person)).status, person).toBe(404);
  expect(await audits()).toBe(before);
  expect((await call("pmr-staff")).status, "staff").not.toBe(404);
});

it("the team's search of ministries answers Harvest staff only, and only from the app's own address", async () => {
  const { POST } = await import("../../src/app/api/platform/ministries/search/route");
  const call = (user: string, from = origin) => {
    caller = user;
    return POST(new Request(`${origin}/api`, { method: "POST", headers: { origin: from, "content-type": "application/json" }, body: JSON.stringify({ search: "church", filter: "all", offset: 0 }) }));
  };
  for (const person of ["pmr-other", "pmr-owner", "pmr-stranger"]) {
    const refused = await call(person);
    expect(refused.status, person).toBe(404);
    expect(await refused.text()).not.toContain("Fixture Church");
  }
  expect((await call("pmr-staff", "https://foreign.example.test")).status).toBe(403);
  expect((await call("pmr-staff")).status, "staff").not.toBe(404);
});
