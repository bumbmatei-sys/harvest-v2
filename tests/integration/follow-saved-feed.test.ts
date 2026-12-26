import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { createCommunity } from "../../src/server/communities";
import { followByHandle, followedMinistries, ministryFollowerTotal } from "../../src/server/follows";
import { followedActivity, markActivityRead } from "../../src/server/followed-feed";
import { listSavedPosts, setSavedPost } from "../../src/server/saved-posts";
import { changeMemberAccess } from "../../src/server/access";
import { setChurchFollow } from "../../src/server/personal-churches";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

const owner = "fsf-owner", ann = "fsf-ann", bob = "fsf-bob";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([owner, ann, bob].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Feed fixture", "evangelist_missionary")).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("follows any ministry with a published page, privately, and unfollows", async () => {
  await expect(followByHandle(f.db, ann, { handle: "feed-fixture", follow: true })).rejects.toMatchObject({ status: 404 });
  const page = await getBioPage(f.db, owner, tenant);
  const saved = await saveBioDraft(f.db, owner, tenant, { version: page.version, handle: "feed-fixture", definition: { ...emptyBioDefinition("Feed Ministry"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  const file = crypto.randomUUID();
  await f.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, tenant, page.id, `workspaces/${tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  await withUser(f.db, owner, (tx) => tx.execute(sql`select public.bio_photo_operate(${tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
  await transitionBioPage(f.db, owner, tenant, { action: "publish", version: (await getBioPage(f.db, owner, tenant)).version });
  await expect(followByHandle(f.db, ann, { handle: "feed-fixture", follow: null })).resolves.toEqual({ following: false });
  await expect(followByHandle(f.db, ann, { handle: "feed-fixture", follow: true })).resolves.toEqual({ following: true });
  expect(await followedMinistries(f.db, ann)).toMatchObject([{ tenantId: tenant, name: "Feed Ministry", handle: "feed-fixture" }]);
  expect(await followedMinistries(f.db, bob)).toEqual([]);
  // The ministry gets no contact, and cannot read who follows.
  const { rows: contacts } = await f.admin.query("select 1 from contacts where tenant_id = $1", [tenant]);
  expect(contacts).toEqual([]);
  const seen = await withUser(f.db, owner, (tx) => tx.execute(sql`select 1 from church_follows`));
  expect(seen.rows).toEqual([]);
  await setChurchFollow(f.db, ann, { tenantId: tenant, follow: false });
  expect(await followedMinistries(f.db, ann)).toEqual([]);
});

it("shows a saved post only while the person can read it, and drops it when it is deleted", async () => {
  const club = (await createCommunity(f.db, owner, tenant, { name: "Saved club", slug: "saved-club" })).id;
  await f.admin.query("update communities set status = 'published' where id = $1", [club]);
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status) values ($1, $2, $3, 'member', 'active')", [tenant, club, ann]);
  await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, $2, 'community', $3, 'admin_grant')", [tenant, ann, club]);
  const general = (await f.admin.query("select id from community_categories where community_id = $1 and name = 'General'", [club])).rows[0].id;
  const body = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Quiet words" }] }] });
  const post = await withUser(f.db, ann, async (tx) => (await tx.execute<{ v: { id: string } }>(sql`select public.community_post_save('saved-club', null::uuid, ${general}::uuid,
    'Saved title', ${body}::jsonb, 'Quiet words', null, null::uuid, '{}'::uuid[], false, false) as v`)).rows[0].v.id);
  // Someone who is not a member cannot save it.
  await expect(setSavedPost(f.db, bob, { community: "saved-club", postId: post, saved: true })).rejects.toMatchObject({ status: 404 });
  await expect(setSavedPost(f.db, ann, { community: "saved-club", postId: post, saved: true })).resolves.toEqual({ saved: true });
  await expect(setSavedPost(f.db, ann, { community: "saved-club", postId: post, saved: true })).resolves.toEqual({ saved: true });
  expect((await listSavedPosts(f.db, ann)).items).toMatchObject([{ postId: post, available: true, title: "Saved title", href: `/communities/saved-club/posts/${post}` }]);
  expect(await listSavedPosts(f.db, bob)).toEqual({ items: [], next: null });
  const exported = (await withUser(f.db, ann, (tx) => tx.execute<{ v: { data: Record<string, unknown[]> } }>(sql`select public.account_export() as v`))).rows[0].v.data;
  expect(exported.savedPosts).toHaveLength(1);
  // A reply to the person's post is in the feed, and only while they can still read it.
  await f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status) values ($1, $2, $3, 'member', 'active')", [tenant, club, bob]);
  await f.admin.query("insert into entitlements (tenant_id, user_id, resource_type, resource_id, source) values ($1, $2, 'community', $3, 'admin_grant')", [tenant, bob, club]);
  await withUser(f.db, bob, (tx) => tx.execute(sql`select public.community_comment_save('saved-club', ${post}::uuid, null, 'Amen')`));
  expect((await followedActivity(f.db, ann, "communities")).items).toMatchObject([{ type: "reply", title: "Saved title", from: "Saved club", unread: true }]);
  expect((await followedActivity(f.db, ann, "ministries")).items.filter((item) => item.type === "reply")).toEqual([]);
  await markActivityRead(f.db, ann);
  expect((await followedActivity(f.db, ann, "communities")).items[0].unread).toBe(false);
  // A removed reply leaves the feed.
  await f.admin.query("update community_comments set removed_at = now() where post_id = $1", [post]);
  expect(await followedActivity(f.db, ann, "communities")).toEqual({ items: [] });
  await f.admin.query("delete from activity_reads");
  await f.admin.query("update community_memberships set status = 'banned' where community_id = $1 and user_id = $2", [club, ann]);
  const [hidden] = (await listSavedPosts(f.db, ann)).items;
  expect(Object.keys(hidden).sort()).toEqual(["available", "postId", "savedAt"]);
  await f.admin.query("update community_memberships set status = 'active' where community_id = $1 and user_id = $2", [club, ann]);
  await withUser(f.db, ann, (tx) => tx.execute(sql`select public.community_post_delete('saved-club', ${post}::uuid)`));
  expect(await listSavedPosts(f.db, ann)).toEqual({ items: [], next: null });
  expect((await f.admin.query("select 1 from community_post_saves")).rows).toEqual([]);
});

it("shows a followed ministry's new public course, and nothing after unfollowing", async () => {
  await followByHandle(f.db, ann, { handle: "feed-fixture", follow: true });
  // A course the ministry page lists: published, opted in and approved for Discover.
  const id = crypto.randomUUID();
  await f.admin.query("insert into catalog_items (tenant_id,id,kind,slug,title,state,visibility) values ($1,$2,'course','first-steps','First steps','published','listed')", [tenant, id]);
  await f.admin.query(`insert into discover_listings(resource_type,resource_id,tenant_id,slug,name,host_name,pricing,admission,search_text,is_free,content_hash,audience,updated_at)
    values ('course',$1,$2,'first-steps','First steps','Feed Ministry','free','{}','first steps',true,$3,'church',now())`, [id, tenant, id]);
  await f.admin.query("insert into discover_controls(tenant_id,resource_type,resource_id,review_state,reviewed_by,reviewed_hash,current_hash,owner_opt_in) values ($1,'course',$2,'approved','x',$3,$3,true)", [tenant, id, id]);
  expect((await followedActivity(f.db, ann, "ministries")).items).toMatchObject([{ type: "course", title: "First steps", from: "Feed Ministry", href: "/courses/first-steps" }]);
  // Listed a day before the follow: not news, beside the one above that is.
  const old = crypto.randomUUID();
  await f.admin.query("insert into catalog_items (tenant_id,id,kind,slug,title,state,visibility) values ($1,$2,'course','older','Older course','published','listed')", [tenant, old]);
  await f.admin.query(`insert into discover_listings(resource_type,resource_id,tenant_id,slug,name,host_name,pricing,admission,search_text,is_free,content_hash,audience,updated_at)
    values ('course',$1,$2,'older','Older course','Feed Ministry','free','{}','older',true,$3,'church',now() - interval '1 day')`, [old, tenant, old]);
  await f.admin.query("insert into discover_controls(tenant_id,resource_type,resource_id,review_state,reviewed_by,reviewed_hash,current_hash,owner_opt_in) values ($1,'course',$2,'approved','x',$3,$3,true)", [tenant, old, old]);
  expect((await followedActivity(f.db, ann, "ministries")).items.map((entry) => entry.title)).toEqual(["First steps"]);
  // Something from before the follow is not news.
  await f.admin.query("update church_follows set created_at = now() + interval '1 minute' where user_id = $1", [ann]);
  expect(await followedActivity(f.db, ann, "ministries")).toEqual({ items: [] });
  await followByHandle(f.db, ann, { handle: "feed-fixture", follow: false });
  expect(await followedActivity(f.db, ann, "ministries")).toEqual({ items: [] });
});

it("shows a follow of an unlisted or offline page as unavailable, and lets the person stop", async () => {
  await followByHandle(f.db, ann, { handle: "feed-fixture", follow: true });
  // The unlisted choice is a later column; stand in for it here.
  await f.admin.query("alter table bio_pages add column if not exists visibility text not null default 'public'");
  await f.admin.query("update bio_pages set visibility = 'unlisted' where tenant_id = $1", [tenant]);
  expect(await followedMinistries(f.db, ann)).toMatchObject([{ tenantId: tenant, name: null, handle: null }]);
  await expect(followByHandle(f.db, bob, { handle: "feed-fixture", follow: true })).rejects.toMatchObject({ status: 404 });
  await f.admin.query("update bio_pages set visibility = 'public' where tenant_id = $1", [tenant]);
  // A published page with no name of its own or in Settings goes by its address.
  await f.admin.query("update bio_pages set published = published || '{\"name\":\"\"}'::jsonb where tenant_id = $1", [tenant]);
  await f.admin.query("delete from ministry_profile_fields where tenant_id = $1 and field = 'name'", [tenant]);
  expect(await followedMinistries(f.db, ann)).toMatchObject([{ name: "@feed-fixture", handle: "feed-fixture" }]);
  await transitionBioPage(f.db, owner, tenant, { action: "unpublish", version: (await getBioPage(f.db, owner, tenant)).version });
  expect(await followedMinistries(f.db, ann)).toMatchObject([{ tenantId: tenant, name: null, handle: null }]);
  await setChurchFollow(f.db, ann, { tenantId: tenant, follow: false });
  expect(await followedMinistries(f.db, ann)).toEqual([]);
});

it("marks the feed read up to now, for this person only", async () => {
  expect(await followedActivity(f.db, ann)).toEqual({ items: [] });
  await expect(markActivityRead(f.db, ann)).resolves.toMatchObject({ readUntil: expect.any(String) });
  await expect(markActivityRead(f.db, ann)).resolves.toMatchObject({ readUntil: expect.any(String) });
  const { rows } = await f.admin.query("select user_id from activity_reads");
  expect(rows).toEqual([{ user_id: ann }]);
});

it("tells owners and admins how many follow, never who, and nothing below five", async () => {
  await expect(ministryFollowerTotal(f.db, ann, tenant)).rejects.toThrow();
  // Not for the owner of another ministry, nor a collaborator who manages settings.
  const neighbour = "fsf-neighbour", helper = "fsf-helper";
  await f.db.insert(users).values([neighbour, helper].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  await createWorkspace(f.db, neighbour, "Next door", "church");
  await putMember(f.db, owner, tenant, `${helper}@example.invalid`, "viewer");
  await changeMemberAccess(f.db, owner, tenant, { userId: helper, role: "collaborator", grants: { settings: "manage" } });
  for (const other of [neighbour, helper]) await expect(ministryFollowerTotal(f.db, other, tenant)).rejects.toThrow();
  expect(await ministryFollowerTotal(f.db, owner, tenant)).toEqual({ total: null });
  const followers = Array.from({ length: 5 }, (_, n) => `fsf-follower-${n}`);
  await f.db.insert(users).values(followers.map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  for (const id of followers.slice(0, 4)) await f.admin.query("insert into church_follows (user_id, tenant_id) values ($1, $2)", [id, tenant]);
  expect(await ministryFollowerTotal(f.db, owner, tenant)).toEqual({ total: null });
  await f.admin.query("insert into church_follows (user_id, tenant_id) values ($1, $2)", [followers[4], tenant]);
  expect(await ministryFollowerTotal(f.db, owner, tenant)).toEqual({ total: 5 });
  expect((await withUser(f.db, owner, (tx) => tx.execute(sql`select 1 from church_follows`))).rows).toEqual([]);
});

it("refuses to follow an expired church that has no published page, and stops naming it", async () => {
  const pastor = "fsf-pastor", staff = "fsf-staff";
  await f.db.insert(users).values([pastor, staff].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  const church = (await createWorkspace(f.db, pastor, "Old listing", "church")).tenantId;
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  await saveMinistryProfile(f.db, pastor, church, { version: 0, published: true, fields: { name: { value: "Old Listing", visibility: "public" } },
    locations: [{ name: "Hall", address1: "2 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
  await setChurchDirectoryOptIn(f.db, pastor, church, { optedIn: true });
  await staffVerifyChurch(f.db, staff, church, { verified: true });
  await expect(setChurchFollow(f.db, bob, { tenantId: church, follow: true })).resolves.toMatchObject({ following: true });
  expect((await followedMinistries(f.db, bob)).find((row) => row.tenantId === church)?.name).toBe("Old Listing");
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '2 years' where tenant_id = $1", [church]);
  expect((await followedMinistries(f.db, bob)).find((row) => row.tenantId === church)?.name).toBeNull();
  await setChurchFollow(f.db, bob, { tenantId: church, follow: false });
  await expect(setChurchFollow(f.db, bob, { tenantId: church, follow: true })).rejects.toMatchObject({ status: 404 });
});
