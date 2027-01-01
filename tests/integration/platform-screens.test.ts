import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { staffSession } from "../../src/server/platform/staff-session";
import { homeCounts, ministryDetail, ministryList, searchLimited, staffHistory } from "../../src/server/platform/screens";
import { teamList } from "../../src/server/platform/team";
import { passSecondCheck } from "../staff-check";

// What the team's Home, Ministries and History may return, and to whom. The second check is stubbed to passed; platform-second-check.test.ts tests it.
let f: Awaited<ReturnType<typeof testDatabase>>;
const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const as = <T>(user: string, work: () => Promise<T>) => staffSession.run(`s-${user}`, work);
const people = ["sc-owner", "sc-admin", "sc-helper", "sc-member", "sc-outsider"];
const grace = "a1000000-0000-4000-8000-000000000001", river = "a1000000-0000-4000-8000-000000000002", south = "a1000000-0000-4000-8000-000000000003";

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values(people.map(id => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  for (const user of people) await q("insert into sessions(id, token, user_id, expires_at, created_at, updated_at) values ($1, $1, $2, now() + interval '1 day', now(), now())", [`s-${user}`, user]);
  await q("select public.platform_staff_grant('sc-owner', 'owner', 'ops')");
  await q("select public.platform_staff_grant('sc-admin', 'admin', 'ops')");
  await q("select public.platform_staff_grant('sc-helper', 'helper', 'ops')");
  await q("select set_config('app.platform_ministries','on',false)");
  for (const [id, name] of [[grace, "Grace Church"], [river, "River Valley Church"], [south, "South Mission"]]) {
    await q("insert into workspaces(tenant_id, name, created_by) values ($1, $2, 'sc-member')", [id, name]);
    await q("insert into workspace_members(tenant_id, user_id, role_id) values ($1, 'sc-member', 'owner')", [id]);
  }
  await q("insert into ministry_plans(tenant_id, plan) values ($1, 'pro')", [grace]);
  await q("insert into ministry_closings(tenant_id) values ($1)", [river]);
  await q("insert into help_reports(user_id, client_key, kind, body, weight) values ('sc-member', gen_random_uuid(), 'problem', 'It will not save', 'stuck')");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("counts for any member of the team and nobody else", async () => {
  const counts = await as("sc-helper", () => homeCounts(f.db, "sc-helper"));
  expect(counts).toMatchObject({ problems: 1, stuck: 1, communities: 0, churches: 0, giving: 0, readingPlans: 0, ministries: 3, newThisWeek: 3, team: 3, plans: { free: 2, pro: 1, starter: 0, organization: 0 } });
  await expect(as("sc-outsider", () => homeCounts(f.db, "sc-outsider"))).rejects.toMatchObject({ cause: { message: "not staff" } });
});

it("lists ministries with plan and state only, searches and filters, and logs a search without its words", async () => {
  const all = await as("sc-helper", () => ministryList(f.db, "sc-helper"));
  expect(all).toMatchObject({ total: 3, matched: 3 });
  expect(all.rows.map(r => [r.name, r.plan, r.state])).toEqual([["Grace Church", "pro", "open"], ["River Valley Church", "free", "closing"], ["South Mission", "free", "open"]]);
  expect(Object.keys(all.rows[0]!).sort()).toEqual(["id", "name", "plan", "since", "state"]);
  expect((await as("sc-helper", () => ministryList(f.db, "sc-helper", { filter: "paying" }))).rows.map(r => r.name)).toEqual(["Grace Church"]);
  expect((await as("sc-helper", () => ministryList(f.db, "sc-helper", { filter: "closing" }))).rows.map(r => r.name)).toEqual(["River Valley Church"]);
  expect((await as("sc-helper", () => ministryList(f.db, "sc-helper", { search: "mission" }))).rows.map(r => r.name)).toEqual(["South Mission"]);
  // A percent sign is text, not a pattern.
  expect((await as("sc-helper", () => ministryList(f.db, "sc-helper", { search: "%" }))).matched).toBe(0);
  await q("select set_config('app.platform_staff','on',false)");
  const logged = (await q("select target_id from platform_staff_audit where action = 'ministries.search'")).rows;
  expect(logged).toEqual([{ target_id: "list" }, { target_id: "list" }]);
  // The reads without words are recorded too, page by page.
  await q("select set_config('app.platform_staff','on',false)");
  const listed = async () => (await q("select count(*)::int n from platform_staff_audit where action = 'ministries.list'")).rows[0].n;
  const before = await listed();
  await as("sc-helper", () => ministryList(f.db, "sc-helper", { offset: 50 }));
  await q("select set_config('app.platform_staff','on',false)");
  expect(await listed()).toBe(before + 1);
});

it("opens one ministry with what it published and counts, and writes it down", async () => {
  const seen = await as("sc-helper", () => ministryDetail(f.db, "sc-helper", grace));
  expect(seen).toMatchObject({ name: "Grace Church", plan: "pro", state: "open", handle: null, contact: null, problems: 1, reports: 0 });
  expect(Object.keys(seen!).sort()).toEqual(["contact", "handle", "id", "name", "plan", "problems", "reports", "since", "state"]);
  await expect(as("sc-helper", () => ministryDetail(f.db, "sc-helper", "a1000000-0000-4000-8000-0000000000ff"))).resolves.toBeNull();
  await expect(as("sc-helper", () => ministryDetail(f.db, "sc-helper", "no"))).resolves.toBeNull();
  await expect(as("sc-outsider", () => ministryDetail(f.db, "sc-outsider", grace))).rejects.toMatchObject({ cause: { message: "not staff" } });
});

it("shows History to owners and admins only, naming who and what", async () => {
  await expect(as("sc-helper", () => staffHistory(f.db, "sc-helper"))).rejects.toMatchObject({ cause: { message: "not staff" } });
  const entries = await as("sc-admin", () => staffHistory(f.db, "sc-admin"));
  expect(entries.find(e => e.action === "ministries.open")).toMatchObject({ actor: "sc-helper", target: "Grace Church" });
  expect(entries.some(e => e.action === "ministries.list")).toBe(false);
  expect((await as("sc-owner", () => staffHistory(f.db, "sc-owner", { actor: "sc-helper" }))).every(e => e.actorId === "sc-helper")).toBe(true);
  expect((await as("sc-owner", () => staffHistory(f.db, "sc-owner", { before: entries.at(-1)!.at }))).some(e => e.id === entries[0]!.id)).toBe(false);
});

it("limits searches to sixty in ten minutes, and tells team members' last sign-in to owners", async () => {
  await q("select set_config('app.platform_staff','on',false)");
  await q("insert into platform_staff_audit(actor_id, action) select 'sc-admin', 'ministries.search' from generate_series(1, 60)");
  await expect(as("sc-admin", () => ministryList(f.db, "sc-admin", { search: "grace" }))).rejects.toSatisfy(searchLimited);
  await expect(as("sc-admin", () => ministryList(f.db, "sc-admin"))).resolves.toBeTruthy();
  const team = await as("sc-owner", () => teamList(f.db, "sc-owner"));
  expect(team.members.every(m => "signedIn" in m && m.signedIn)).toBe(true);
});
