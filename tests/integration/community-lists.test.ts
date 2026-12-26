import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, listCategories, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { getPost, memberDirectory, saveComment, savePost } from "../../src/server/community-forum";
import { moderateMember, moderationMembers } from "../../src/server/community-moderation";
import { chatStaffPage, saveChatSettings } from "../../src/server/community-chat";
import { searchCommunity } from "../../src/server/community-search";

// Lots of data, points 6 and 9: long threads, big member lists and the banned person nobody could find.
let f: Awaited<ReturnType<typeof testDatabase>>, a: string, club: string, general: string;
const slug = "busy-club";

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["l-owner", "l-one"].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  a = (await createWorkspace(f.db, "l-owner", "Busy Church", "church")).tenantId;
  club = (await createCommunity(f.db, "l-owner", a, { name: "Busy club", slug })).id;
  const { version } = await getCommunity(f.db, "l-owner", a, club);
  const updated = await updateCommunity(f.db, "l-owner", a, club, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, "l-owner", a, club, { version: updated.version, published: true });
  await enterCommunity(f.db, "l-one", slug, { rulesVersion: 0, adult: true });
  general = (await listCategories(f.db, "l-owner", a, club))[0].id;
  // 1,100 more members, joined before anyone who is looked for below.
  await f.admin.query(`insert into users (id, name, email, email_verified) select 'crowd-' || n, 'Crowd ' || n, 'crowd-' || n || '@example.test', true from generate_series(1, 1100) n`);
  await f.admin.query(`insert into community_memberships (tenant_id, community_id, user_id, role, status, joined_at)
    select $1, $2, 'crowd-' || n, 'member', 'active', timestamptz '2025-01-01' + n * interval '1 minute' from generate_series(1, 1100) n`, [a, club]);
  await f.admin.query(`insert into entitlements select (jsonb_populate_record(e, jsonb_build_object('id', gen_random_uuid(), 'user_id', 'crowd-' || n))).*
    from entitlements e, generate_series(1, 1100) n where e.tenant_id = $1 and e.user_id = 'l-one' and e.resource_id = $2`, [a, club]);
  await f.admin.query(`update communities set member_count = (select count(*) from community_memberships where community_id = $1 and status = 'active') where id = $1`, [club]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("shows the newest comments of a long thread and the earlier ones on asking", async () => {
  const post = await savePost(f.db, "l-one", slug, { categoryId: general, title: "Long", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start" }] }] } });
  await saveComment(f.db, "l-one", slug, post.id!, { body: "first" });
  // Written past the posting limit, which is not what is tried here.
  await f.admin.query(`set session_replication_role = replica; insert into community_comments (tenant_id, community_id, post_id, author_id, body, created_at)
    select tenant_id, community_id, post_id, author_id, 'later ' || n, created_at + n * interval '1 second' from community_comments, generate_series(1, 520) n where post_id = '${post.id}'; set session_replication_role = origin`);
  const short = await getPost(f.db, "l-one", slug, post.id!);
  expect(short).toMatchObject({ earlier: true, total: 521 });
  expect(short.comments).toHaveLength(500);
  expect(short.comments.at(-1)!.body).toBe("later 520");
  const all = await getPost(f.db, "l-one", slug, post.id!, 1000);
  expect(all).toMatchObject({ earlier: false, total: 521 });
  expect(all.comments[0].body).toBe("first");
});

it("says there are more members than it read, and searches all of them on the server", async () => {
  const first = await memberDirectory(f.db, "l-one", slug);
  expect(first).toMatchObject({ more: true });
  expect(first.members).toHaveLength(1000);
  const found = await memberDirectory(f.db, "l-one", slug, { query: "Crowd 1100" });
  expect(found).toMatchObject({ more: false, members: [{ name: "Crowd 1100" }] });
  const rest = await memberDirectory(f.db, "l-one", slug, { limit: 2000 });
  expect(rest.more).toBe(false);
  expect(rest.members.length).toBeGreaterThan(1100);
});

it("keeps a banned person findable so the ban can be lifted", async () => {
  await moderateMember(f.db, "l-owner", slug, { action: "ban", userId: "crowd-1100" });
  const list = await moderationMembers(f.db, "l-owner", slug);
  expect(list.members[0]).toMatchObject({ userId: "crowd-1100", status: "banned" });
  const searched = await moderationMembers(f.db, "l-owner", slug, "crowd 1100");
  expect(searched.members.map((m) => m.userId)).toEqual(["crowd-1100"]);
  await expect(moderationMembers(f.db, "l-one", slug, "crowd")).rejects.toMatchObject({ status: 404 });
});

it("gives chat the community's member count, not the number of rows it read", async () => {
  await saveChatSettings(f.db, "l-owner", slug, { chatEnabled: true, dmPolicy: "channels_only" });
  const { rows: [{ count }] } = await f.admin.query("select member_count::int as count from communities where id = $1", [club]);
  expect((await chatStaffPage(f.db, "l-one", slug))!.memberCount).toBe(count);
  expect((await chatStaffPage(f.db, "l-owner", slug))!.memberCount).toBe(count);
});

it("finds a member past the first thousand in the community's own search", async () => {
  expect((await searchCommunity(f.db, "l-one", slug, "Crowd 1099")).members).toEqual([{ id: "crowd-1099", name: "Crowd 1099" }]);
});
