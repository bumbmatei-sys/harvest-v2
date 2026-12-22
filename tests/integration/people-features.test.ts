import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, getWorkspace, putMember, updateWorkspacePeopleFeatures } from "../../src/server/workspaces";
import { createCompany } from "../../src/server/companies";
import { changeMemberAccess } from "../../src/server/access";
import { createPipeline, createStage, listPipelines } from "../../src/server/crm-deals";
import { searchWorkspaceRecords } from "../../src/server/phone-search";
import { AccessError } from "../../src/server/permissions";

// People features: off for a new ministry, switched by owners and admins only, and a switch hides menus and search, never records.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["pf-owner", "pf-admin", "pf-member"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "pf-owner", "Grace Fellowship", "church")).tenantId;
  await putMember(f.db, "pf-owner", tenant, "pf-admin@example.invalid", "admin");
  await putMember(f.db, "pf-owner", tenant, "pf-member@example.invalid", "member");
}, 120000);
afterAll(async () => { await f?.close(); });

const flags = async () => { const row = await getWorkspace(f.db, "pf-owner", tenant); return [row.peopleOrganizations, row.peoplePipelines]; };

it("a church starts with both off; owner and admin switch one at a time and it is audited; a member cannot", async () => {
  expect(await flags()).toEqual([false, false]);
  expect(await updateWorkspacePeopleFeatures(f.db, "pf-owner", tenant, { organizations: true })).toEqual({ organizations: true, pipelines: false });
  expect(await updateWorkspacePeopleFeatures(f.db, "pf-admin", tenant, { pipelines: true })).toEqual({ organizations: true, pipelines: true });
  expect((await f.admin.query("select 1 from audit_logs where tenant_id=$1 and action='workspace.people_features_update'", [tenant])).rowCount).toBe(2);
  const denied = await updateWorkspacePeopleFeatures(f.db, "pf-member", tenant, { pipelines: false }).then(() => null, (e) => e);
  expect(denied).toBeInstanceOf(AccessError);
  expect((denied as AccessError).status).toBe(403);
  // A collaborator with the Settings area may change other settings, not these.
  await f.admin.query("insert into users (id, name, email) values ('pf-collab', 'pf-collab', 'pf-collab@example.invalid')");
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, 'pf-collab', 'collaborator')", [tenant]);
  await changeMemberAccess(f.db, "pf-owner", tenant, { userId: "pf-collab", role: "collaborator", grants: { settings: "manage" } });
  await expect(updateWorkspacePeopleFeatures(f.db, "pf-collab", tenant, { pipelines: false })).rejects.toMatchObject({ status: 403 });
  await expect(updateWorkspacePeopleFeatures(f.db, "pf-owner", tenant, {})).rejects.toThrow();
});

it("an organization leaves search while the feature is off and comes back unchanged", async () => {
  await createCompany(f.db, "pf-owner", tenant, { name: "Hope Bakery" });
  const found = async () => (await searchWorkspaceRecords(f.db, "pf-owner", tenant, "Hope Bak")).filter((hit) => hit.kind === "organization").length;
  expect(await found()).toBe(1);
  await updateWorkspacePeopleFeatures(f.db, "pf-owner", tenant, { organizations: false });
  expect(await found()).toBe(0);
  await updateWorkspacePeopleFeatures(f.db, "pf-owner", tenant, { organizations: true });
  expect(await found()).toBe(1);
});

it("a new ministry's default follows its type: Pipelines off for churches only, Organizations off for all", async () => {
  // Without the staging and test flag, as in production.
  vi.stubEnv("HARVEST_PEOPLE_FEATURES", undefined);
  const types = [["ministry_nonprofit", true], ["evangelist_missionary", true], ["creator", true], [null, true], ["church", false]] as const;
  for (const [index, [audience, pipelines]] of types.entries()) {
    const user = `pf-type-${index}`;
    await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid`, emailVerified: true });
    const made = await createWorkspace(f.db, user, `Type ${index}`, audience);
    expect([audience, made.peopleOrganizations, made.peoplePipelines]).toEqual([audience, false, pipelines]);
  }
});

it("the migration's backfill keeps what a ministry already uses", async () => {
  const migration = await readFile("drizzle/0277_people_features.sql", "utf8");
  const church = async (user: string) => {
    await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid`, emailVerified: true });
    return (await createWorkspace(f.db, user, user, "church")).tenantId;
  };
  // A church that only visited Pipelines (the default is seeded), one with a second pipeline, one with a changed stage, and a nonprofit.
  const visited = await church("pf-visited"), second = await church("pf-second"), staged = await church("pf-staged");
  await listPipelines(f.db, "pf-visited", visited);
  await listPipelines(f.db, "pf-second", second);
  await createPipeline(f.db, "pf-second", second, { name: "Visitors" });
  const [seeded] = await listPipelines(f.db, "pf-staged", staged);
  await createStage(f.db, "pf-staged", staged, seeded!.id, { name: "Visited" });
  await f.db.insert(users).values({ id: "pf-nonprofit", name: "n", email: "pf-nonprofit@example.invalid", emailVerified: true });
  const nonprofit = (await createWorkspace(f.db, "pf-nonprofit", "Relief", "ministry_nonprofit")).tenantId;
  await f.admin.query("update workspaces set people_organizations = false, people_pipelines = false");
  if (f.migrationOwner) await f.admin.query(`SET ROLE ${f.migrationOwner}`);
  try { await f.admin.query(migration.slice(migration.indexOf("DO $$"))); } finally { if (f.migrationOwner) await f.admin.query("RESET ROLE"); }
  const stored = async (id: string) => (await f.admin.query("select people_organizations as o, people_pipelines as p from workspaces where tenant_id=$1", [id])).rows[0];
  // The first church has an organization and no card.
  expect(await stored(tenant)).toEqual({ o: true, p: false });
  expect(await stored(visited)).toEqual({ o: false, p: false });
  expect(await stored(second)).toEqual({ o: false, p: true });
  expect(await stored(staged)).toEqual({ o: false, p: true });
  expect(await stored(nonprofit)).toEqual({ o: false, p: true });
});
