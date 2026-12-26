import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { saveChatSettings } from "../../src/server/community-chat";
import { dmStart } from "../../src/server/community-dm";
import { createCommunity } from "../../src/server/communities";
import { harvestConversations, harvestUnreadCount } from "../../src/server/harvest-inbox";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>, tenant: string, otherTenant: string;
const slug = "unread-club";
const ids = ["owner", "alice", "bob", "outsider", "other"];

async function join(community: string, workspace: string, id: string) {
  await fixture.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values($1,$2,$3,'member','active')", [workspace, community, id]);
  await fixture.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant')", [workspace, id, community]);
}

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@qa.harvest.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(fixture.db, "owner", "Synthetic ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(fixture.db, "other", "Other synthetic ministry", "church")).tenantId;
  const club = (await createCommunity(fixture.db, "owner", tenant, { name: "Synthetic group", slug })).id;
  const remote = (await createCommunity(fixture.db, "other", otherTenant, { name: "Other group", slug: "unread-other" })).id;
  await fixture.admin.query("update communities set status='published'");
  for (const id of ["alice", "bob"]) await join(club, tenant, id);
  await join(remote, otherTenant, "outsider");
  await saveChatSettings(fixture.db, "owner", slug, { chatEnabled: true, dmPolicy: "members" });
  const opened = await dmStart(fixture.db, "alice", slug, { targetUserId: "bob", body: "Synthetic private message", client_id: randomUUID() }) as { outcome: string };
  expect(opened.outcome).toBe("ok");
}, 90_000);
afterAll(async () => { await fixture?.close(); });
afterEach(() => { vi.unstubAllEnvs(); });

it("counts the recipient's unread private conversation in the ministry and personal scopes, matching the Inbox rows", async () => {
  expect(await harvestUnreadCount(fixture.db, "bob", tenant)).toBe(1);
  expect(await harvestUnreadCount(fixture.db, "bob", null)).toBe(1);
  const rows = (await harvestConversations(fixture.db, "bob", tenant))!;
  expect(rows.reduce((total, row) => total + (row.kind === "dm" && row.unread > 0 ? 1 : 0), 0)).toBe(1);
  // The sender has nothing unread.
  expect(await harvestUnreadCount(fixture.db, "alice", tenant)).toBe(0);
});

it("reads only the caller's own memberships in the ministry asked for", async () => {
  expect(await harvestUnreadCount(fixture.db, "bob", otherTenant)).toBe(0);
  expect(await harvestUnreadCount(fixture.db, "outsider", tenant)).toBe(0);
  expect(await harvestUnreadCount(fixture.db, "outsider", null)).toBe(0);
  expect(await harvestUnreadCount(fixture.db, "owner", tenant)).toBe(0);
});

it("answers null when community chat is off", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("HARVEST_STAGING_SCREENS", "");
  vi.stubEnv("HARVEST_COMMUNITIES", "");
  expect(await harvestUnreadCount(fixture.db, "bob", tenant)).toBeNull();
});
