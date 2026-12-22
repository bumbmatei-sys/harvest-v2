import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, getWorkspace, putMember, updateWorkspacePeopleFeatures } from "../../src/server/workspaces";
import { createCompany } from "../../src/server/companies";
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

it("starts off; owner and admin switch one at a time and it is audited; a member cannot", async () => {
  expect(await flags()).toEqual([false, false]);
  expect(await updateWorkspacePeopleFeatures(f.db, "pf-owner", tenant, { organizations: true })).toEqual({ organizations: true, pipelines: false });
  expect(await updateWorkspacePeopleFeatures(f.db, "pf-admin", tenant, { pipelines: true })).toEqual({ organizations: true, pipelines: true });
  expect((await f.admin.query("select 1 from audit_logs where tenant_id=$1 and action='workspace.people_features_update'", [tenant])).rowCount).toBe(2);
  const denied = await updateWorkspacePeopleFeatures(f.db, "pf-member", tenant, { pipelines: false }).then(() => null, (e) => e);
  expect(denied).toBeInstanceOf(AccessError);
  expect((denied as AccessError).status).toBe(403);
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

it("the migration's backfill turns a feature on only where the ministry already uses it", async () => {
  await f.admin.query("update workspaces set people_organizations = false, people_pipelines = false where tenant_id=$1", [tenant]);
  const migration = await readFile("drizzle/0295_people_features.sql", "utf8");
  if (f.migrationOwner) await f.admin.query(`SET ROLE ${f.migrationOwner}`);
  try { await f.admin.query(migration.slice(migration.indexOf("DO $$"))); } finally { if (f.migrationOwner) await f.admin.query("RESET ROLE"); }
  // It has an organization and no card.
  expect(await flags()).toEqual([true, false]);
});
