import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { dmBlock, dmList, dmMessages, dmReport, dmSend } from "@/server/community-dm";
import { changeSupport, listSupport, openSupport, sendSupport } from "@/server/community-support";
import { createCommunity } from "@/server/communities";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const [owner, moderator, member, peer, guest, otherOwner] =
  ["owner", "moderator", "member", "peer", "guest", "other-owner"].map(role => `synthetic-support-${role}`);
const slug = "synthetic-support-space", otherSlug = "synthetic-support-other";
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenantId: string, communityId: string;
const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Outbound calls are disabled"));

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, moderator, member, peer, guest, otherOwner].map(id =>
    ({ id, name: "Synthetic " + id, email: id + "@example.invalid" })));
  ({ tenantId } = await createWorkspace(f.db, owner, "Synthetic support ministry"));
  ({ id: communityId } = await createCommunity(f.db, owner, tenantId, { slug, name: "Synthetic support community" }));
  const other = await createWorkspace(f.db, otherOwner, "Synthetic other ministry");
  await createCommunity(f.db, otherOwner, other.tenantId, { slug: otherSlug, name: "Synthetic other community" });
  await f.admin.query("update communities set status = 'published', dm_policy='channels_only'");
  for (const [user, role] of [[moderator, "moderator"], [member, "member"], [peer, "member"]]) {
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
async function open() {
  const result = await openSupport(f.db, member, slug);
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
