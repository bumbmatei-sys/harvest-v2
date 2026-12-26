import { randomBytes, randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { leaveMinistry, removeMember } from "../../src/server/access";
import { archiveCommunity, createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { listLiveComments, postLiveComment } from "../../src/server/community-live-comments";
import { saveLiveEvent } from "../../src/server/community-live";
import { submitLivePrayer } from "../../src/server/community-live-prayer";
import { enterCommunity, getPublicCommunity } from "../../src/server/community-joining";
import { createDoc } from "../../src/server/docs";
import { getSharing, setShare } from "../../src/server/docs-sharing";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-removed-member-secret-0123456789";

// A3, D1, D5 (docs/plans/while-working.md): leaving or being removed from a ministry ends every staff role in its communities and the document
// shares; an archived community's livestream takes nothing. Runs under a restricted migration owner so the definer policies are real.
const [owner, admin, mod, leader, plain] = ["owner", "admin", "mod", "leader", "plain"].map((id) => `rm-${id}`);
const email = (user: string) => `${user}@example.invalid`;
let f: Awaited<ReturnType<typeof testDatabase>>, pool: Pool, db: typeof f.db, tenant: string, led: string;
const slug = "rm-led", other = "rm-other";
const membership = async (community: string, user: string) => (await f.admin.query("select role,status,can_manage_support from community_memberships where community_id=$1 and user_id=$2", [community, user])).rows[0];
const shares = async (user: string) => (await f.admin.query("select count(*)::int as n from doc_shares where user_id=$1", [user])).rows[0].n;

async function published(user: string, address: string) {
  const { id } = await createCommunity(db, user, tenant, { slug: address, name: `Synthetic ${address}` });
  const { version } = await getCommunity(db, user, tenant, id);
  const updated = await updateCommunity(db, user, tenant, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(db, user, tenant, id, { version: updated.version, published: true });
  return id;
}
async function join(user: string, address: string) {
  const page = (await getPublicCommunity(db, address))!;
  await enterCommunity(db, user, address, { adult: true, rulesVersion: page.rulesVersion, questionsVersion: page.questionsVersion });
}

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_DOCS", "enabled");
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_COMMENTS", "enabled");
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_PRAYER", "enabled");
  vi.stubEnv("LIVE_PRAYER_KEK_V1", randomBytes(32).toString("hex"));
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  f = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: f.appURL, max: 4, statement_timeout: 15_000 });
  db = drizzle(pool, { schema }) as typeof f.db;
  await db.insert(schema.users).values([owner, admin, mod, leader, plain].map((id) => ({ id, name: id, email: email(id) })));
  tenant = (await createWorkspace(db, owner, "Synthetic removal ministry", "church")).tenantId;
  await putMember(db, owner, tenant, email(admin), "admin");
  for (const user of [mod, leader, plain]) await putMember(db, owner, tenant, email(user), "member");
  led = await published(admin, slug);
  await published(owner, other);
  await join(mod, slug);
  await join(plain, slug);
  await f.admin.query("update community_memberships set role='moderator', can_manage_support=true where community_id=$1 and user_id=$2", [led, mod]);
  const doc = await createDoc(db, owner, tenant, { title: "Synthetic plan" });
  await setShare(db, owner, tenant, doc.id, { userId: leader, role: "edit" });
  await setShare(db, owner, tenant, doc.id, { userId: plain, role: "view" });
}, 240_000);
const repair = () => readFileSync("drizzle/0409_member_leaves_staff_roles.sql", "utf8").split("--> statement-breakpoint").at(-1)!;
afterAll(async () => { vi.unstubAllEnvs(); await pool?.end(); await f?.close(); });

it("a removed community owner becomes an ordinary member and an owner of the ministry takes the community", async () => {
  await removeMember(db, owner, tenant, admin);
  expect(await membership(led, admin)).toMatchObject({ role: "member", status: "active" });
  expect(await membership(led, owner)).toMatchObject({ role: "owner", status: "active" });
  // As the removed person: no host view of comments, and nothing of the ministry side.
  const config = { title: "Synthetic Live", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString(), commentsMode: "open" as const };
  await expect(saveLiveEvent(db, admin, slug, null, { ...config, state: "scheduled", version: 0 })).rejects.toMatchObject({ status: 404 });
  await expect(getCommunity(db, admin, tenant, led)).rejects.toMatchObject({ status: 403 });
});

it("a moderator who leaves stays a member without moderation", async () => {
  await leaveMinistry(db, mod, tenant);
  expect(await membership(led, mod)).toMatchObject({ role: "member", status: "active", can_manage_support: false });
  expect(await membership(led, plain)).toMatchObject({ role: "member", status: "active" });
});

it("document shares end with the membership and do not come back on rejoining", async () => {
  expect(await shares(leader)).toBe(1);
  await removeMember(db, owner, tenant, leader);
  expect(await shares(leader)).toBe(0);
  expect(await shares(plain)).toBe(1);
  await putMember(db, owner, tenant, email(leader), "member");
  const [{ id }] = (await f.admin.query("select id from docs where tenant_id=$1", [tenant])).rows;
  expect((await getSharing(db, owner, tenant, id)).shares.map((share) => share.userId)).toEqual([plain]);
});

it("an archived community's livestream takes no comment and no prayer request", async () => {
  const config = { title: "Synthetic Live", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString(), commentsMode: "open" as const };
  const scheduled = await saveLiveEvent(db, owner, slug, null, { ...config, state: "scheduled", version: 0 });
  const event = await saveLiveEvent(db, owner, slug, scheduled.id, { ...config, state: "live", version: scheduled.version });
  await postLiveComment(db, plain, slug, event.id, { body: "Before", clientId: randomUUID() });
  await archiveCommunity(db, owner, tenant, led, { archived: true });
  // Members already lose the archived community; its hosts still read it, so the stream itself has to refuse them.
  await expect(postLiveComment(db, plain, slug, event.id, { body: "After", clientId: randomUUID() })).rejects.toThrow();
  await expect(postLiveComment(db, owner, slug, event.id, { body: "After", clientId: randomUUID() })).rejects.toThrow();
  await expect(submitLivePrayer(db, owner, slug, event.id, { body: "Synthetic request", identity: "named", privateReviewConsent: true, wallOptIn: false })).rejects.toThrow();
  expect((await f.admin.query("select count(*)::int as n from community_live_comments where community_id=$1", [led])).rows[0].n).toBe(1);
  expect((await listLiveComments(db, owner, slug, event.id)).comments.length).toBe(1);
});

it("the migration repairs what earlier removals left behind, and keeps roles given since", async () => {
  await putMember(db, owner, tenant, email(admin), "member");
  const [{ id: docId }] = (await f.admin.query("select id from docs where tenant_id=$1", [tenant])).rows;
  // As before the fix: a removed person still owns a community and still has a share.
  await f.admin.query("delete from workspace_members where tenant_id=$1 and user_id=$2", [tenant, mod]).catch(() => {});
  await f.admin.query("update community_memberships set role='moderator', updated_at=now()-interval '1 day' where community_id=$1 and user_id=$2", [led, mod]);
  const migration = repair();
  await f.admin.query(migration);
  expect(await membership(led, mod)).toMatchObject({ role: "member" });
  expect(await membership(led, owner)).toMatchObject({ role: "owner" });
  expect((await getSharing(db, owner, tenant, docId)).shares.map((share) => share.userId)).toEqual([plain]);
});

/** A ministry of its own with a second admin who owns one community, live or archived. */
async function handOver(key: string, archived: boolean, existing: boolean) {
  const [boss, second] = [`rm-${key}-boss`, `rm-${key}-second`];
  await db.insert(schema.users).values([boss, second].map((id) => ({ id, name: id, email: email(id), emailVerified: true })));
  const ministry = (await createWorkspace(db, boss, `Synthetic ${key}`, "church")).tenantId;
  await putMember(db, boss, ministry, email(second), "admin");
  const { id } = await createCommunity(db, second, ministry, { slug: `rm-${key}`, name: `Synthetic ${key}` });
  const { version } = await getCommunity(db, second, ministry, id);
  const updated = await updateCommunity(db, second, ministry, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(db, second, ministry, id, { version: updated.version, published: true });
  // The ministry owner is already a member, or has no row at all.
  if (existing) await join(boss, `rm-${key}`);
  if (archived) await archiveCommunity(db, boss, ministry, id, { archived: true });
  return { boss, second, ministry, id };
}

it.each([["removed-new", false], ["removed-member", true]] as const)("an archived community is handed over when its owner is %s", async (key, existing) => {
  const it_ = await handOver(key, true, existing);
  await removeMember(db, it_.boss, it_.ministry, it_.second);
  expect(await membership(it_.id, it_.boss)).toMatchObject({ role: "owner", status: "active" });
  expect(await membership(it_.id, it_.second)).toMatchObject({ role: "member" });
});

it("an owner of an archived community can leave", async () => {
  const it_ = await handOver("leaves", true, false);
  await leaveMinistry(db, it_.second, it_.ministry);
  expect(await membership(it_.id, it_.boss)).toMatchObject({ role: "owner", status: "active" });
});

it("the app cannot use the hand-over flag to pass the archive guard", async () => {
  const it_ = await handOver("guard", true, false);
  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const [name, value] of [["app.user_id", it_.boss], ["app.tenant_id", it_.ministry], ["app.community_hand_over", it_.id]]) await client.query("select set_config($1, $2, true)", [name, value]);
    await expect(client.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values($1,$2,$3,'owner','active')", [it_.ministry, it_.id, it_.boss]))
      .rejects.toMatchObject({ code: "P0423" });
  } finally { await client.query("rollback"); client.release(); }
});

it.each([["deleted-live", false], ["deleted-archived", true]] as const)("deleting the account leaves no community without an owner (%s)", async (key, archived) => {
  const it_ = await handOver(key, archived, false);
  await deleteMyAccount(db, it_.second, new Date(), { confirm: "DELETE" }, null);
  expect(await membership(it_.id, it_.boss)).toMatchObject({ role: "owner", status: "active" });
  expect(await membership(it_.id, it_.second)).toBeUndefined();
});

it("the repair hands over an archived community and one nobody owns", async () => {
  const old = await handOver("repair-old", true, false), orphan = await handOver("repair-orphan", true, false);
  // As before the fix: removed, the row left as it was; and an owner whose account is gone.
  await f.admin.query("alter table workspace_members disable trigger workspace_member_staff_ends");
  await removeMember(db, old.boss, old.ministry, old.second);
  await f.admin.query("alter table workspace_members enable trigger workspace_member_staff_ends");
  await f.admin.query("delete from community_memberships where community_id=$1", [orphan.id]);
  await f.admin.query(repair());
  expect(await membership(old.id, old.boss)).toMatchObject({ role: "owner", status: "active" });
  expect(await membership(old.id, old.second)).toMatchObject({ role: "member" });
  expect(await membership(orphan.id, orphan.boss)).toMatchObject({ role: "owner", status: "active" });
});
