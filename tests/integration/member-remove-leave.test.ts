import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { testDatabase } from "../database";
import * as schema from "../../src/db/schema";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { changeMemberAccess, leaveMinistry, removeMember } from "../../src/server/access";
import { AccessError } from "../../src/server/permissions";
import { writeNote } from "../../src/server/personal-notes";

vi.mock("server-only", () => ({}));

// Removing a member and leaving a ministry (Settings → Members and access). Runs under a restricted migration owner so the definer policies are real.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const ids = ["rl-owner", "rl-owner2", "rl-admin", "rl-admin2", "rl-member", "rl-viewer", "rl-outsider"];
const status = async (p: Promise<unknown>) => { const e = await p.then(() => null, (x) => x); expect(e).toBeInstanceOf(AccessError); return (e as AccessError).status; };
const isMember = async (id: string) => (await f.admin.query("select 1 from workspace_members where tenant_id=$1 and user_id=$2", [tenant, id])).rowCount === 1;
const audits = async (action: string) => (await f.admin.query("select 1 from audit_logs where tenant_id=$1 and action=$2", [tenant, action])).rowCount;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "rl-owner", "Grace Fellowship", "church")).tenantId;
  other = (await createWorkspace(f.db, "rl-outsider", "Elsewhere", "church")).tenantId;
  for (const [id, role] of [["rl-admin", "admin"], ["rl-admin2", "admin"], ["rl-member", "member"], ["rl-viewer", "viewer"]] as const) await putMember(f.db, "rl-owner", tenant, `${id}@example.invalid`, role);
}, 120000);
afterAll(async () => { await f?.close(); });

it("members and viewers cannot remove anyone; nobody removes themselves or an owner", async () => {
  expect(await status(removeMember(f.db, "rl-member", tenant, "rl-viewer"))).toBe(403);
  expect(await status(removeMember(f.db, "rl-viewer", tenant, "rl-member"))).toBe(403);
  expect(await status(removeMember(f.db, "rl-admin", tenant, "rl-owner"))).toBe(403);
  expect(await status(removeMember(f.db, "rl-owner", tenant, "rl-owner"))).toBe(403);
  expect(await status(removeMember(f.db, "rl-outsider", tenant, "rl-viewer"))).toBe(403);
  // Another ministry's owner cannot "leave" this one either.
  expect(await status(leaveMinistry(f.db, "rl-outsider", tenant))).toBe(403);
  expect(await isMember("rl-viewer")).toBe(true);
});
it("an unknown target is 404 and another ministry's member cannot be removed", async () => {
  expect(await status(removeMember(f.db, "rl-owner", tenant, "rl-nobody"))).toBe(404);
  expect(await status(removeMember(f.db, "rl-outsider", other, "rl-viewer"))).toBe(404);
  expect(await isMember("rl-viewer")).toBe(true);
});
it("an admin removes a member and the removal is audited; an admin cannot remove another admin without the admin-management right", async () => {
  await removeMember(f.db, "rl-admin", tenant, "rl-viewer");
  expect(await isMember("rl-viewer")).toBe(false);
  expect(await audits("member.remove")).toBe(1);
  expect(await status(removeMember(f.db, "rl-admin", tenant, "rl-admin2"))).toBe(403);
  expect(await isMember("rl-admin2")).toBe(true);
});
it("an owner removes an admin", async () => {
  await removeMember(f.db, "rl-owner", tenant, "rl-admin2");
  expect(await isMember("rl-admin2")).toBe(false);
  expect(await audits("member.remove")).toBe(2);
});
it("a member leaves; the last owner cannot, a second owner can", async () => {
  await leaveMinistry(f.db, "rl-member", tenant);
  expect(await isMember("rl-member")).toBe(false);
  expect(await audits("member.leave")).toBe(1);
  expect(await status(leaveMinistry(f.db, "rl-owner", tenant))).toBe(409);
  expect(await isMember("rl-owner")).toBe(true);
  await putMember(f.db, "rl-owner", tenant, "rl-owner2@example.invalid", "member");
  await changeMemberAccess(f.db, "rl-owner", tenant, { userId: "rl-owner2", role: "owner" });
  await leaveMinistry(f.db, "rl-owner", tenant);
  expect(await isMember("rl-owner")).toBe(false);
  expect(await status(leaveMinistry(f.db, "rl-owner", tenant))).toBe(403);
});
it("two owners leaving at the same moment: exactly one leaves, the other is refused (no ownerless ministry)", async () => {
  await f.db.insert(users).values(["rl-r1", "rl-r2"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const racing = (await createWorkspace(f.db, "rl-r1", "Race Fellowship", "church")).tenantId;
  await putMember(f.db, "rl-r1", racing, "rl-r2@example.invalid", "member");
  await changeMemberAccess(f.db, "rl-r1", racing, { userId: "rl-r2", role: "owner" });
  // Two real connections (the fixture pool holds one), so both transactions are open at once.
  const second = new Pool({ connectionString: f.appURL, max: 1 }), other = drizzle(second, { schema });
  const outcomes = await Promise.allSettled([leaveMinistry(f.db, "rl-r1", racing), leaveMinistry(other, "rl-r2", racing)]).finally(() => second.end());
  expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
  const refused = outcomes.find((o) => o.status === "rejected") as PromiseRejectedResult;
  expect((refused.reason as AccessError).status).toBe(409);
  expect((await f.admin.query("select 1 from workspace_members where tenant_id=$1 and role_id='owner'", [racing])).rowCount).toBe(1);
});

it("leaving or being removed takes nothing from the person's own account", async () => {
  const person = "rl-keeps";
  await f.db.insert(users).values({ id: person, name: person, email: `${person}@example.invalid`, emailVerified: true });
  await f.admin.query("insert into personal_prayers(user_id,title) values ($1,'Synthetic prayer')", [person]);
  await writeNote(f.db, person, { action: "note", title: "Synthetic note" });
  const owned = async () => (await f.admin.query(`select (select count(*)::int from users where id=$1) as account, (select count(*)::int from personal_prayers where user_id=$1) as prayers,
    (select count(*)::int from personal_notes where user_id=$1) as notes`, [person])).rows[0];
  const before = await owned();
  expect(before).toEqual({ account: 1, prayers: 1, notes: 1 });
  await putMember(f.db, "rl-owner2", tenant, `${person}@example.invalid`, "member");
  await leaveMinistry(f.db, person, tenant);
  expect(await owned()).toEqual(before);
  await putMember(f.db, "rl-owner2", tenant, `${person}@example.invalid`, "member");
  await removeMember(f.db, "rl-owner2", tenant, person);
  expect(await isMember(person)).toBe(false);
  expect(await owned()).toEqual(before);
});
