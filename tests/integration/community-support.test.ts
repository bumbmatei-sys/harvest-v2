import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { dmBlock, dmBlockConversation, dmList, dmMessages, dmReport, dmSend } from "@/server/community-dm";
import { changeSupport, listSupport, openSupport, sendSupport } from "@/server/community-support";
import { createCommunity } from "@/server/communities";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const [owner, moderator, member, peer, guest, otherOwner, staff, leaver] =
  ["owner", "moderator", "member", "peer", "guest", "other-owner", "ministry-admin", "leaver"].map(role => `synthetic-support-${role}`);
const slug = "synthetic-support-space", otherSlug = "synthetic-support-other";
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenantId: string, communityId: string;
const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Outbound calls are disabled"));

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, moderator, member, peer, guest, otherOwner, staff, leaver].map(id =>
    ({ id, name: "Synthetic " + id, email: id + "@example.invalid" })));
  ({ tenantId } = await createWorkspace(f.db, owner, "Synthetic support ministry"));
  ({ id: communityId } = await createCommunity(f.db, owner, tenantId, { slug, name: "Synthetic support community" }));
  const other = await createWorkspace(f.db, otherOwner, "Synthetic other ministry");
  await createCommunity(f.db, otherOwner, other.tenantId, { slug: otherSlug, name: "Synthetic other community" });
  await f.admin.query("update communities set status = 'published', dm_policy='channels_only'");
  // A ministry admin with Communities access who is not a community member is a support host too (the staff rule).
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin')", [tenantId, staff]);
  for (const [user, role] of [[moderator, "moderator"], [member, "member"], [peer, "member"], [leaver, "member"]]) {
    await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status) values ($1,$2,$3,$4,'active')",
      [tenantId, communityId, user, role]);
    await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1,$2,'community',$3,'admin_grant')",
      [tenantId, user, communityId]);
  }
}, 120_000);
afterAll(async () => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
  await f?.close();
});

type Thread = { id: string; memberId: string };
async function open(user = member) {
  const result = await openSupport(f.db, user, slug);
  expect(result.outcome).toBe("ok");
  return result.thread as Thread;
}
const inbox = (user: string, status = "open") => listSupport(f.db, user, slug, new URLSearchParams({ scope: "inbox", status }));
const messages = (user: string, id: string, address = slug) => dmMessages(f.db, user, address, id, new URLSearchParams(), null);
const send = (user: string, id: string, body: string) => sendSupport(f.db, user, slug, id, { body, clientId: randomUUID() });

it("opens once and enforces the current host role, active membership and tenant scope", async () => {
  const { id } = await open();
  expect(await open()).toMatchObject({ id });
  expect(await openSupport(f.db, guest, slug)).toMatchObject({ outcome: "not_found" });
  expect(await inbox(member)).toMatchObject({ outcome: "forbidden" });
  expect(await inbox(moderator)).toMatchObject({ outcome: "forbidden" });
  expect(await messages(peer, id)).toMatchObject({ outcome: "not_found" });
  expect(await messages(otherOwner, id, otherSlug)).toMatchObject({ outcome: "not_found" });
  expect(await messages(otherOwner, id)).toMatchObject({ outcome: "not_found" });
  expect(await send(member, id, "Synthetic support question")).toMatchObject({ outcome: "ok" });
  expect(await inbox(owner)).toMatchObject({ outcome: "ok", threads: [{ id, unread: 1 }] });
  expect(await messages(owner, id)).toMatchObject({ outcome: "ok", events: [{ body: "Synthetic support question" }] });
  expect(await dmList(f.db, owner, slug)).toMatchObject({ outcome: "ok", items: [] });
  expect(await dmSend(f.db, owner, slug, id, { body: "Synthetic ordinary DM", client_id: randomUUID() })).toMatchObject({ outcome: "not_found" });
  expect(await f.admin.query("select kind from community_notifications where tenant_id=$1 and recipient_id=$2 and target_id=$3", [tenantId, owner, id]))
    .toMatchObject({ rows: [{ kind: "dm" }] });
  expect(await changeSupport(f.db, owner, slug, { action: "permission", userId: moderator, enabled: true })).toMatchObject({ outcome: "ok" });
  expect(await inbox(moderator)).toMatchObject({ outcome: "ok", threads: [{ id, unread: 1 }] });
  expect(await changeSupport(f.db, moderator, slug, { action: "read", id, upTo: "1" })).toMatchObject({ thread: { unread: 0 } });
  expect(await changeSupport(f.db, owner, slug, { action: "permission", userId: moderator, enabled: false })).toMatchObject({ outcome: "ok" });
  expect(await messages(moderator, id)).toMatchObject({ outcome: "not_found" });
});

it("assigns, closes, reopens, reports and respects bans and blocks", async () => {
  const { id } = await open();
  expect(await changeSupport(f.db, member, slug, { action: "update", id, status: "closed" })).toMatchObject({ outcome: "forbidden" });
  expect(await changeSupport(f.db, owner, slug, { action: "update", id, status: "closed", assignedTo: owner }))
    .toMatchObject({ thread: { id, status: "closed", assignedTo: owner } });
  expect(await inbox(owner)).toMatchObject({ threads: [] });
  expect(await inbox(owner, "closed")).toMatchObject({ threads: [{ id }] });
  expect(await send(member, id, "Synthetic blocked by closure")).toMatchObject({ outcome: "not_available" });
  await changeSupport(f.db, owner, slug, { action: "update", id, status: "open" });
  const reply = await send(owner, id, "Synthetic host response");
  expect(reply).toMatchObject({ outcome: "ok" });
  const message = reply.message as { id: string };
  expect(await dmReport(f.db, member, slug, { messageId: message.id, reason: "other" }, id))
    .toMatchObject({ outcome: "ok" });
  await dmBlock(f.db, member, slug, { targetUserId: owner }, false);
  expect(await send(owner, id, "Synthetic blocked reply")).toMatchObject({ outcome: "not_found" });
  await dmBlock(f.db, member, slug, { targetUserId: owner }, true);
  await f.admin.query("update community_memberships set status='banned' where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, member]);
  expect(await openSupport(f.db, member, slug)).toMatchObject({ outcome: "not_found" });
  expect(await messages(member, id)).toMatchObject({ outcome: "not_found" });
  expect(await inbox(owner)).toMatchObject({ threads: [] });
  await expect(f.pool.query("select * from community_support_threads")).rejects.toMatchObject({ code: "42501" });
});

const audit = async (target: string) => (await f.admin.query(`select action, metadata from audit_logs
  where tenant_id = $1 and target_id = $2 and actor_id = $3 and action like 'community.support.%' order by created_at, id`, [tenantId, target, staff])).rows;

it("treats ministry owners and admins as hosts and audits permission, assignment and status changes", async () => {
  await f.admin.query("update community_memberships set status='active' where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, member]);
  const { id } = await open();
  expect(await send(member, id, "Synthetic question for staff")).toMatchObject({ outcome: "ok" });
  expect(await inbox(staff)).toMatchObject({ outcome: "ok", threads: [{ id }] });
  expect((await f.admin.query("select count(*)::int n from community_notifications where recipient_id=$1 and target_id=$2", [staff, id])).rows[0].n).toBe(1);
  expect(await changeSupport(f.db, staff, slug, { action: "update", id, assignedTo: staff })).toMatchObject({ thread: { assignedTo: staff } });
  expect(await changeSupport(f.db, staff, slug, { action: "update", id, status: "closed" })).toMatchObject({ thread: { status: "closed" } });
  expect(await changeSupport(f.db, staff, slug, { action: "update", id, status: "open", assignedTo: null })).toMatchObject({ thread: { status: "open", assignedTo: null } });
  expect(await changeSupport(f.db, staff, slug, { action: "permission", userId: moderator, enabled: true })).toMatchObject({ outcome: "ok" });
  expect(await changeSupport(f.db, staff, slug, { action: "permission", userId: moderator, enabled: false })).toMatchObject({ outcome: "ok" });
  const entries = await audit(id);
  expect(entries).toHaveLength(4);
  expect(entries).toEqual(expect.arrayContaining([
    { action: "community.support.assign", metadata: { assignedTo: staff } },
    { action: "community.support.close", metadata: {} },
    { action: "community.support.reopen", metadata: {} },
    { action: "community.support.unassign", metadata: {} },
  ]));
  expect(await audit(communityId)).toEqual(expect.arrayContaining([
    { action: "community.support.grant", metadata: { userId: moderator } },
    { action: "community.support.revoke", metadata: { userId: moderator } },
  ]));
});

it("refuses Block from a support thread and assigning a host blocked with the member", async () => {
  const { id } = await open();
  expect(await dmBlockConversation(f.db, owner, slug, id, {}, false)).toMatchObject({ outcome: "not_found" });
  expect(await dmBlockConversation(f.db, member, slug, id, {}, false)).toMatchObject({ outcome: "not_found" });
  expect((await f.admin.query("select count(*)::int n from community_dm_blocks where tenant_id=$1", [tenantId])).rows[0].n).toBe(0);
  await dmBlock(f.db, member, slug, { targetUserId: owner }, false);
  expect(await changeSupport(f.db, staff, slug, { action: "update", id, assignedTo: owner })).toMatchObject({ outcome: "invalid" });
  await dmBlock(f.db, member, slug, { targetUserId: owner }, true);
});

it("does not count a support thread against the private-message start cap", async () => {
  await open(leaver);
  const capped = async () => (await f.admin.query("select public.community_dm_start_capped($1,$2,$3,now(),false) v", [tenantId, communityId, leaver])).rows[0].v;
  await f.admin.query(`insert into community_dm_conversations (tenant_id, community_id, pair_key, origin, started_by)
    select $1, $2, 'synthetic-cap-' || g, 'member', $3 from generate_series(1, 2) g`, [tenantId, communityId, leaver]);
  expect(await capped()).toBe(false);
  await f.admin.query("delete from community_dm_conversations where pair_key like 'synthetic-cap-%'");
});

it("keeps the thread when the member leaves and removes it only with the membership", async () => {
  const { id } = await open(leaver);
  expect(await send(leaver, id, "Synthetic message before leaving")).toMatchObject({ outcome: "ok" });
  await f.admin.query("update community_memberships set status='left' where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, leaver]);
  const kept = async () => (await f.admin.query(
    "select (select count(*)::int from community_support_threads where conversation_id=$1) threads, (select count(*)::int from community_dm_messages where conversation_id=$1 and author_id=$2) messages",
    [id, leaver])).rows[0];
  expect(await kept()).toEqual({ threads: 1, messages: 1 });
  expect(await messages(leaver, id)).toMatchObject({ outcome: "not_found" });
  await f.admin.query("update community_memberships set status='active' where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, leaver]);
  expect(await open(leaver)).toMatchObject({ id });
  await f.admin.query("delete from community_memberships where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, leaver]);
  expect(await kept()).toEqual({ threads: 0, messages: 0 });
  expect((await f.admin.query("select count(*)::int n from community_dm_conversations where id=$1", [id])).rows[0].n).toBe(0);
});
