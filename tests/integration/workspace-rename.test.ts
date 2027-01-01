import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember, updateWorkspaceName } from "../../src/server/workspaces";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { AccessError } from "../../src/server/permissions";

// Ministry rename: workspaces.name is canonical. A public-profile name follows it, keeping its visibility, only while the two were the same.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["rn-owner", "rn-admin", "rn-member"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "rn-owner", "Grace Fellowship", "church")).tenantId;
  await putMember(f.db, "rn-owner", tenant, "rn-admin@example.invalid", "admin");
  await putMember(f.db, "rn-owner", tenant, "rn-member@example.invalid", "member");
  await saveMinistryProfile(f.db, "rn-owner", tenant, { version: 0, published: true, fields: { name: { value: "Grace Fellowship", visibility: "public" } } });
}, 120000);
afterAll(async () => { await f?.close(); });

it("owner and admin rename; the public profile name and audit follow; a member cannot", async () => {
  await updateWorkspaceName(f.db, "rn-owner", tenant, { name: "  Grace Church  " });
  expect((await f.admin.query("select name from workspaces where tenant_id=$1", [tenant])).rows[0].name).toBe("Grace Church");
  const field = (await f.admin.query("select value, visibility from ministry_profile_fields where tenant_id=$1 and field='name'", [tenant])).rows[0];
  expect(field).toEqual({ value: "Grace Church", visibility: "public" });
  await updateWorkspaceName(f.db, "rn-admin", tenant, { name: "Grace Community" });
  expect((await f.admin.query("select 1 from audit_logs where tenant_id=$1 and action='workspace.rename'", [tenant])).rowCount).toBe(2);
  const denied = await updateWorkspaceName(f.db, "rn-member", tenant, { name: "No" }).then(() => null, (e) => e);
  expect(denied).toBeInstanceOf(AccessError);
  expect((denied as AccessError).status).toBe(403);
  await expect(updateWorkspaceName(f.db, "rn-owner", tenant, { name: "   " })).rejects.toThrow();
});

it("leaves a public name someone chose themselves, and follows again once the two are the same", async () => {
  const ministry = (await createWorkspace(f.db, "rn-admin", "Harbor Ministries", "church")).tenantId;
  await saveMinistryProfile(f.db, "rn-admin", ministry, { version: 0, published: true, fields: { name: { value: "Harbor Church Downtown", visibility: "public" } } });
  const shown = async () => (await f.admin.query("select value from ministry_profile_fields where tenant_id=$1 and field='name'", [ministry])).rows[0].value;
  const version = async () => (await f.admin.query("select version from ministry_profiles where tenant_id=$1", [ministry])).rows[0].version;
  const before = await version();
  expect(await updateWorkspaceName(f.db, "rn-admin", ministry, { name: "Harbor Outreach" })).toEqual({ name: "Harbor Outreach" });
  expect([await shown(), await version()]).toEqual(["Harbor Church Downtown", before]);
  // Renamed to the public name: the two are the same from here, so the next rename takes the public name along.
  await updateWorkspaceName(f.db, "rn-admin", ministry, { name: "Harbor Church Downtown" });
  await updateWorkspaceName(f.db, "rn-admin", ministry, { name: "Harbor House" });
  expect(await shown()).toBe("Harbor House");
  // A screen that saw a chosen name says so: a half-typed name equal to it must not make the next save take it along.
  await updateWorkspaceName(f.db, "rn-admin", ministry, { name: "Harbor House Office", keepPublicName: true });
  expect(await shown()).toBe("Harbor House");
});
