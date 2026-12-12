import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, updateCommunity } from "../../src/server/communities";
import { decideApplication } from "../../src/server/community-applications";
import { forumContext, saveComment, savePost, toggleLike } from "../../src/server/community-forum";
import { dismissWelcome, listNotifications, markRead, savePreferences, unreadCount } from "../../src/server/community-notifications";

// C15a services: bell list, unread count, mark read, preferences, welcome card, application decision notices.
let f: Awaited<ReturnType<typeof testDatabase>>, a: string, club: string, general: string;
const people = ["s-owner", "s-author", "s-replier", "s-applicant", "s-outsider"];
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] };

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  a = (await createWorkspace(f.db, "s-owner", "Grace Church", "church")).tenantId;
  club = (await createCommunity(f.db, "s-owner", a, { name: "Service club", slug: "service-club" })).id;
  await f.admin.query("update communities set status = 'published' where id = $1", [club]);
  for (const user of ["s-author", "s-replier"]) {
    await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status, joined_at) values ($1, $2, $3, 'member', 'active', now())", [a, club, user]);
    await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, $2, 'community', $3, 'admin_grant')", [a, user, club]);
  }
  general = (await f.admin.query("select id from community_categories where community_id = $1", [club])).rows[0].id;
});
afterAll(async () => { await f?.close(); });

it("lists notifications, counts unread, marks read and honours preferences", async () => {
  const p = await savePost(f.db, "s-author", "service-club", { categoryId: general, title: "Prayer", body });
  await saveComment(f.db, "s-replier", "service-club", p.id!, { body: "Amen" });
  await toggleLike(f.db, "s-replier", "service-club", { targetType: "post", targetId: p.id });
  expect(await unreadCount(f.db, "s-author", "service-club")).toBe(2);
  const { items, unread } = await listNotifications(f.db, "s-author", "service-club");
  expect(unread).toBe(2);
  expect(items.map((i) => i.kind).sort()).toEqual(["like", "reply"]);
  expect(items[0].actorName).toBe("s-replier");
  await markRead(f.db, "s-author", "service-club", { ids: [items[0].id] });
  expect(await unreadCount(f.db, "s-author", "service-club")).toBe(1);
  await markRead(f.db, "s-author", "service-club", { ids: null });
  expect(await unreadCount(f.db, "s-author", "service-club")).toBe(0);
  await expect(markRead(f.db, "s-author", "service-club", { ids: ["nope"] })).rejects.toThrow();
  await savePreferences(f.db, "s-author", "service-club", { replies: false, likes: true, announcements: true, muted: false });
  await saveComment(f.db, "s-replier", "service-club", p.id!, { body: "More" });
  expect(await unreadCount(f.db, "s-author", "service-club")).toBe(0);
  expect((await forumContext(f.db, "s-author", "service-club"))!.prefs).toEqual({ replies: false, likes: true, announcements: true, muted: false, email: "important" });
  await expect(savePreferences(f.db, "s-author", "service-club", { replies: false })).rejects.toThrow();
  for (const call of [() => listNotifications(f.db, "s-outsider", "service-club"), () => unreadCount(f.db, "s-outsider", "service-club"), () => savePreferences(f.db, "s-outsider", "service-club", { replies: true, likes: true, announcements: true, muted: false })])
    await expect(call()).rejects.toMatchObject({ status: 404 });
});

it("stores the welcome message and introductions category, then dismisses the card once", async () => {
  const edit = async (changes: Record<string, unknown>) => updateCommunity(f.db, "s-owner", a, club, { version: (await getCommunity(f.db, "s-owner", a, club)).version, ...changes });
  const other = (await f.admin.query("insert into community_categories (tenant_id, community_id, name, position) select $1, $2, 'Hello', 1 returning id", [a, club])).rows[0].id;
  await edit({ welcomeMessage: "  Welcome, friend.  ", introCategoryId: other });
  const before = await forumContext(f.db, "s-replier", "service-club");
  expect(before!.welcome).toEqual({ message: "Welcome, friend.", introCategoryId: other, dismissed: false });
  await expect(edit({ welcomeMessage: "x".repeat(1001) })).rejects.toThrow();
  await expect(edit({ introCategoryId: crypto.randomUUID() })).rejects.toMatchObject({ status: 400 });
  await dismissWelcome(f.db, "s-replier", "service-club");
  expect((await forumContext(f.db, "s-replier", "service-club"))!.welcome.dismissed).toBe(true);
  expect((await forumContext(f.db, "s-author", "service-club"))!.welcome.dismissed).toBe(false);
  await edit({ welcomeMessage: null, introCategoryId: null });
  expect((await forumContext(f.db, "s-author", "service-club"))!.welcome).toMatchObject({ message: null, introCategoryId: null });
});

it("notifies applicants of decisions through the staff path", async () => {
  const [{ id: application }] = (await f.admin.query("insert into community_applications (tenant_id, community_id, user_id, status, answers, questions_version, rules_version, adult_confirmed_at) values ($1, $2, 's-applicant', 'pending', '{}'::jsonb, 0, 0, now()) returning id", [a, club])).rows;
  await decideApplication(f.db, "s-owner", a, club, application, { action: "request_info", message: "Tell us more" });
  await decideApplication(f.db, "s-owner", a, club, application, { action: "approve" });
  const rows = (await f.admin.query("select kind, detail, actor_id from community_notifications where recipient_id = 's-applicant' order by created_at")).rows;
  expect(rows.map((r) => r.detail.status)).toEqual(["info_requested", "approved"]);
  expect(rows.every((r) => r.kind === "application" && r.actor_id === "s-owner")).toBe(true);
  // Now a member: the bell shows the approval.
  expect((await listNotifications(f.db, "s-applicant", "service-club")).items.map((i) => i.kind)).toEqual(["application", "application"]);
});

it("projects only community-visible actors for stored notices and announcements", async () => {
  const grant = await f.admin.query<{ callable: boolean }>(
    "select has_function_privilege('harvest_app', 'public.community_notice_actor(uuid,uuid,text,text,boolean,text)', 'EXECUTE') as callable",
  );
  expect(grant.rows[0].callable).toBe(false);
  await savePreferences(f.db, "s-author", "service-club", { replies: true, likes: true, announcements: true, muted: false });
  const post = await savePost(f.db, "s-author", "service-club", { categoryId: general, title: "Actors", body });
  expect((await saveComment(f.db, "s-replier", "service-club", post.id!, { body: "A synthetic reply" })).outcome).toBe("ok");
  const replyActor = async () => {
    const { items } = await listNotifications(f.db, "s-author", "service-club");
    const notice = items.find((item) => item.postId === post.id && item.kind === "reply");
    expect(notice).toBeDefined();
    return notice;
  };
  const visible = { actorUserId: "s-replier", actorName: "Community name", actorPhotoUrl: null, actorUnavailable: false };
  const unavailable = { actorUserId: null, actorName: null, actorPhotoUrl: null, actorUnavailable: true };
  await f.admin.query("update users set image = 'https://example.test/account-only.png' where id = 's-replier'");
  await f.admin.query(`
    insert into community_member_profiles (tenant_id, community_id, user_id, display_name, visibility)
    values ($1, $2, 's-replier', 'Community name', 'unlisted')
  `, [a, club]);
  expect(await replyActor()).toMatchObject(visible);

  // Blocking works from the viewer's side only.
  const block = async (viewer: string, target: string) => f.admin.query(`
    insert into community_dm_blocks (tenant_id, community_id, blocker_id, blocked_id) values ($1, $2, $3, $4)
  `, [a, club, viewer, target]);
  await block("s-replier", "s-author");
  expect(await replyActor()).toMatchObject(visible);
  await block("s-author", "s-replier");
  expect(await replyActor()).toMatchObject(unavailable);
  await f.admin.query("delete from community_dm_blocks where community_id = $1", [club]);

  await f.admin.query("update community_member_profiles set visibility = 'private' where community_id = $1 and user_id = 's-replier'", [club]);
  expect(await replyActor()).toMatchObject(unavailable);
  await f.admin.query("update community_member_profiles set visibility = 'members' where community_id = $1 and user_id = 's-replier'", [club]);
  for (const status of ["removed", "banned"]) {
    await f.admin.query("update community_memberships set status = $1 where community_id = $2 and user_id = 's-replier'", [status, club]);
    expect(await replyActor()).toMatchObject(unavailable);
  }
  await f.admin.query("update community_memberships set status = 'active' where community_id = $1 and user_id = 's-replier'", [club]);
  expect(await replyActor()).toMatchObject(visible);

  const announcement = await savePost(f.db, "s-replier", "service-club", { categoryId: general, title: "Announcement", body });
  await f.admin.query("update community_posts set pinned = true where id = $1", [announcement.id]);
  const announcementActor = async () => (await listNotifications(f.db, "s-author", "service-club")).items.find(
    (item) => item.kind === "announcement" && item.postId === announcement.id,
  );
  expect(await announcementActor()).toMatchObject(visible);
  await block("s-author", "s-replier");
  expect(await announcementActor()).toMatchObject(unavailable);
});
