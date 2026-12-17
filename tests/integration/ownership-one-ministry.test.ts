import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/db/client")>(),
  getDb: () => f.db,
}));
vi.mock("../../src/server/http", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/server/http")>(),
  verifiedUser: async () => actor,
  verifyOrigin: () => {},
}));
import { POST as createMinistryRoute } from "../../src/app/api/workspaces/route";
import { testDatabase } from "../database";
import * as schema from "../../src/db/schema";
import { createWorkspace, getWorkspace, listWorkspaces, updateWorkspaceAudience } from "../../src/server/workspaces";
import { ownershipTransfer } from "../../src/server/ownership-transfer";
import { acceptInvitation, changeMemberAccess, inviteMember } from "../../src/server/access";
import { landingPath, ownsMinistry } from "../../src/lib/ministry-landing";

// One owned ministry per account (17 Dec 2026). Synthetic people and ministries only.
const owner = "own-owner", other = "own-other", staff = "own-staff", legacy = "own-legacy", plain = "own-plain", invitee = "own-invitee", inviter = "own-inviter";
let actor = owner;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, legacySecond: string, inviteMinistry: string;

const createRequest = (body: unknown) => new Request("https://app.example.invalid/api/workspaces", { method: "POST", body: JSON.stringify(body) });

beforeAll(async () => {
  // Invitation links are built from the site address (synthetic origin, no mail is sent: delivery is off).
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.invalid");
  f = await testDatabase({ migrationOwner: true });
  for (const id of [owner, other, staff, legacy, plain, invitee, inviter]) await f.db.insert(schema.users).values({ id, name: id, email: `${id}@example.invalid`, emailVerified: true });
  // The account that owns a ministry and tries to create another one is refused; the ministry itself is kept.
  actor = owner;
  tenant = (await createWorkspace(f.db, owner, "Grace Church", "church")).tenantId;
  // Hope Outreach belongs to `other`, so `other` owns a ministry before any transfer to them is tried.
  await createWorkspace(f.db, other, "Hope Outreach", "ministry_nonprofit");
  inviteMinistry = (await createWorkspace(f.db, inviter, "Invite Target", null)).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("creates a ministry with no type through the route, and refuses a second ministry for an account that owns one", async () => {
  actor = plain;
  const created = await createMinistryRoute(createRequest({ name: "No Type Yet" }));
  expect(created.status).toBe(201);
  expect((await created.json()).audience).toBeNull();

  actor = plain;
  const refused = await createMinistryRoute(createRequest({ name: "A Second One", audience: "church" }));
  expect(refused.status).toBe(409);
  expect((await refused.json()).error).toBe("You already own a ministry. Each account can own one ministry.");
  await expect(createWorkspace(f.db, plain, "Direct second")).rejects.toMatchObject({ status: 409 });

  // The type stays optional and editable for the ministry that was created without one.
  const [mine] = (await listWorkspaces(f.db, plain)).filter((m) => m.name === "No Type Yet");
  await updateWorkspaceAudience(f.db, plain, mine.tenantId, { audience: "evangelist_missionary" });
  expect((await getWorkspace(f.db, plain, mine.tenantId)).audience).toBe("evangelist_missionary");
});

it("keeps a grandfathered account's several owned ministries, and refuses a new one", async () => {
  const first = (await createWorkspace(f.db, legacy, "Legacy First", "church")).tenantId;
  // Grandfathered: a second owned ministry written before the rule existed (synthetic row, written as the database owner).
  const [row] = (await f.admin.query<{ tenant_id: string }>("insert into workspaces (name, created_by, created_at) values ('Legacy Second', $1, now() - interval '1 day') returning tenant_id", [legacy])).rows;
  legacySecond = row.tenant_id;
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'owner')", [legacySecond, legacy]);

  actor = legacy;
  const list = await listWorkspaces(f.db, legacy);
  expect(list.map((m) => m.tenantId).sort()).toEqual([first, legacySecond].sort());
  expect(list.every((m) => m.role === "owner")).toBe(true);
  // Both still open for the owner.
  expect((await getWorkspace(f.db, legacy, first)).role).toBe("owner");
  expect((await getWorkspace(f.db, legacy, legacySecond)).role).toBe("owner");
  // Landing: the last one opened wins; with nothing opened, the oldest owned ministry.
  expect(landingPath(list, first)).toBe(`/workspaces/${first}/home`);
  expect(landingPath(list, undefined)).toBe(`/workspaces/${legacySecond}/home`);
  expect(ownsMinistry(list)).toBe(true);
  // A new ministry is still refused.
  await expect(createWorkspace(f.db, legacy, "Legacy Third")).rejects.toMatchObject({ status: 409 });
});

it("refuses an accepted ownership transfer that would give the recipient a second ministry, and leaves the offer open", async () => {
  // `other` owns Hope Outreach; they are admin of Grace Church, which `owner` owns.
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'admin')", [tenant, other]);
  actor = owner;
  const { id } = await ownershipTransfer(f.db, owner, tenant, { action: "offer", recipientUserId: other }) as { id: string };

  actor = other;
  await expect(ownershipTransfer(f.db, other, tenant, { action: "accept", offerId: id })).rejects.toMatchObject({
    status: 409,
    message: "This account already owns a ministry, so it can’t take ownership of another one.",
  });
  // The refusal rolls back: the offer is still pending and the owner can cancel it.
  actor = owner;
  expect((await ownershipTransfer(f.db, owner, tenant, { action: "status", offerId: id }))).toMatchObject({ outcome: "pending" });
  expect(await ownershipTransfer(f.db, owner, tenant, { action: "cancel", offerId: id })).toEqual({ outcome: "cancelled" });
  expect((await getWorkspace(f.db, owner, tenant)).role).toBe("owner");
});

it("allows an accepted ownership transfer to a person who owns no ministry", async () => {
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, 'admin')", [tenant, staff]);
  actor = owner;
  const { id } = await ownershipTransfer(f.db, owner, tenant, { action: "offer", recipientUserId: staff }) as { id: string };
  actor = staff;
  expect(await ownershipTransfer(f.db, staff, tenant, { action: "accept", offerId: id })).toMatchObject({ outcome: "accepted" });
  expect((await getWorkspace(f.db, staff, tenant)).role).toBe("owner");
});

it("still lets an owner of one ministry be invited to another ministry as staff", async () => {
  actor = inviter;
  const invited = await inviteMember(f.db, inviter, inviteMinistry, { email: `${invitee}@example.invalid`, role: "member", grants: {} });
  const token = new URLSearchParams(new URL(invited.acceptUrl).hash.slice(1)).get("token");
  expect(token).toBeTruthy();

  actor = invitee;
  // Invitee owns nothing yet: accepting makes them a member, never an owner, so the rule does not apply.
  expect(await acceptInvitation(f.db, invitee, token)).toMatchObject({ tenantId: inviteMinistry, role: "member", joined: true });
  const list = await listWorkspaces(f.db, invitee);
  expect(list.map((m) => [m.tenantId, m.role])).toEqual([[inviteMinistry, "member"]]);
  expect(ownsMinistry(list)).toBe(false);

  // An owner of a ministry can also be invited as staff somewhere else.
  const ownerInvite = await inviteMember(f.db, inviter, inviteMinistry, { email: `${owner}@example.invalid`, role: "admin", grants: {} });
  const ownerToken = new URLSearchParams(new URL(ownerInvite.acceptUrl).hash.slice(1)).get("token");
  actor = owner;
  expect(await acceptInvitation(f.db, owner, ownerToken)).toMatchObject({ tenantId: inviteMinistry, role: "admin", joined: true });
  expect((await listWorkspaces(f.db, owner)).find((m) => m.tenantId === inviteMinistry)?.role).toBe("admin");
  // The transfer above moved Grace Church to `staff`; the previous owner is now its admin.
  expect((await getWorkspace(f.db, owner, tenant)).role).toBe("admin");
});

it("refuses a co-owner grant to someone who already owns another ministry, and allows one to someone who owns nothing else", async () => {
  // co-a owns Co One; co-b owns Co Two and is staff in Co One; co-c is staff in Co One and owns nothing (17 Dec 2026, migration 0246).
  for (const id of ["co-a", "co-b", "co-c"]) await f.db.insert(schema.users).values({ id, name: id, email: `${id}@example.invalid`, emailVerified: true });
  const coOne = (await createWorkspace(f.db, "co-a", "Co One", "church")).tenantId;
  await createWorkspace(f.db, "co-b", "Co Two", "church");
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, 'co-b', 'admin'), ($1, 'co-c', 'admin')", [coOne]);

  await expect(changeMemberAccess(f.db, "co-a", coOne, { userId: "co-b", role: "owner", grants: {}, canManageAdmins: false })).rejects.toMatchObject({
    status: 409,
    message: "You already own a ministry. Each account can own one ministry.",
  });
  // The refusal writes nothing: co-b stays staff in Co One.
  expect((await f.admin.query("select role_id from workspace_members where tenant_id = $1 and user_id = 'co-b'", [coOne])).rows).toEqual([{ role_id: "admin" }]);

  expect(await changeMemberAccess(f.db, "co-a", coOne, { userId: "co-c", role: "owner", grants: {}, canManageAdmins: false })).toMatchObject({ role: "owner" });
  expect((await getWorkspace(f.db, "co-c", coOne)).role).toBe("owner");
  expect((await getWorkspace(f.db, "co-a", coOne)).role).toBe("owner");
});
