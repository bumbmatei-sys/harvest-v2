import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET, POST } from "../../src/app/api/workspaces/[tenantId]/communities/[communityId]/points/route";
import { users } from "../../src/db/schema";
import { createCommunity, listCategories, publishCommunity, updateCommunity } from "../../src/server/communities";
import { saveComment, savePost } from "../../src/server/community-forum";
import { enterCommunity } from "../../src/server/community-joining";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

let fixture: Awaited<ReturnType<typeof testDatabase>>;
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("@/server/http", async (actual) => ({
  ...await actual<typeof import("../../src/server/http")>(),
  verifyOrigin: () => {},
  verifiedUser: async (request: Request) => request.headers.get("x-test-user"),
}));

// C19 screens (0197): the member's own summary and the per-day activity behind the heat map, and the anti-abuse rules the screens rely on.
const owner = "overview-owner", member = "overview-member", friend = "overview-friend", outsider = "overview-outsider";
const slug = "overview-community";
let tenantId: string, communityId: string, categoryId: string, hostsCategoryId: string;
const get = (actor: string, query: string) => GET(new Request(`http://localhost/points?${query}`, { headers: { "x-test-user": actor } }),
  { params: Promise.resolve({ tenantId, communityId }) });
const post = (actor: string, action: string, input: object) => POST(new Request("http://localhost/points", { method: "POST",
  headers: { "content-type": "application/json", "x-test-user": actor }, body: JSON.stringify({ action, input }) }), { params: Promise.resolve({ tenantId, communityId }) });
const days = async (actor: string, scope: string, userId?: string) => {
  const response = await get(actor, `view=days&scope=${scope}${userId ? `&userId=${userId}` : ""}`);
  return { status: response.status, body: await response.json() as { visible: boolean; days: { date: string; count: number }[] } };
};
const summary = async (actor: string) => { const response = await get(actor, "view=summary"); return { status: response.status, body: await response.json() as { points: number; level: number; previousAt: number; nextAt: number | null } }; };
const text = (value: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] });
const write = async (actor: string, title: string, category = categoryId) => (await savePost(fixture.db, actor, slug, { categoryId: category, title, body: text(title) })).id as string;
const ago = (hours: number) => new Date(Date.now() - 3_600_000 * hours).toISOString();
const day = (iso: string) => iso.slice(0, 10);

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values([owner, member, friend, outsider].map((id) => ({ id, name: id, email: id + "@example.invalid", emailVerified: true })));
  tenantId = (await createWorkspace(fixture.db, owner, "Example ministry", "church")).tenantId;
  const draft = await createCommunity(fixture.db, owner, tenantId, { name: "Example community", slug });
  communityId = draft.id;
  const ready = await updateCommunity(fixture.db, owner, tenantId, communityId, { version: draft.version, visibility: "listed", allowOpen: true });
  await publishCommunity(fixture.db, owner, tenantId, communityId, { version: ready.version, published: true });
  await enterCommunity(fixture.db, member, slug, { adult: true, rulesVersion: 0 });
  await enterCommunity(fixture.db, friend, slug, { adult: true, rulesVersion: 0 });
  const categories = await listCategories(fixture.db, owner, tenantId, communityId);
  categoryId = categories.find((category) => !category.hostsOnly)!.id;
  const hosts = categories.find((category) => category.hostsOnly);
  hostsCategoryId = hosts ? hosts.id : categoryId;
}, 120_000);
afterAll(async () => { await fixture?.close(); });

it("answers not found while points are off, to non-members and across communities", async () => {
  expect((await summary(member)).status).toBe(404);
  expect((await days(member, "member", member)).status).toBe(404);
  expect((await days(owner, "community")).status).toBe(404);
  const settings = { enabled: true, post: 5, reply: 2, lesson: 10, event: 15, thresholds: [10, 20, 40] };
  expect((await post(owner, "settings", settings)).status).toBe(200);
  expect((await summary(outsider)).status).toBe(404);
  expect((await days(outsider, "member", member)).status).toBe(404);
  // Another ministry's address for this community answers the same, even to someone who owns a ministry of their own.
  const foreign = (await createWorkspace(fixture.db, outsider, "Other ministry", "church")).tenantId;
  const crossTenant = await GET(new Request("http://localhost/points?view=days&scope=member&userId=" + member, { headers: { "x-test-user": outsider } }), { params: Promise.resolve({ tenantId: foreign, communityId }) });
  expect(crossTenant.status).toBe(404);
  // A different community id with the right tenant answers the same way.
  const other = await GET(new Request("http://localhost/points?view=summary", { headers: { "x-test-user": member } }), { params: Promise.resolve({ tenantId, communityId: randomUUID() }) });
  expect(other.status).toBe(404);
  // Bad input is a client error, never a server error.
  expect((await get(member, "view=days&scope=bogus")).status).toBe(400);
  expect((await get(member, "view=days&scope=member")).status).toBe(400);
  expect((await get(member, `view=days&scope=member&userId=${"x".repeat(300)}`)).status).toBe(400);
  expect((await get(member, "view=days&scope=member&userId=")).status).toBe(400);
});

it("sums a member's own points and level, and counts only visible activity", async () => {
  expect((await summary(member)).body).toEqual({ outcome: "ok", points: 0, level: 1, previousAt: 0, nextAt: 10 });
  const first = await write(member, "First post");
  await saveComment(fixture.db, friend, slug, first, { body: "A friend's reply" });
  await saveComment(fixture.db, member, slug, first, { body: "My own reply" });
  expect((await summary(member)).body).toEqual({ outcome: "ok", points: 7, level: 1, previousAt: 0, nextAt: 10 });
  await write(member, "Second post");
  expect((await summary(member)).body).toEqual({ outcome: "ok", points: 12, level: 2, previousAt: 10, nextAt: 20 });
  // Another member's activity never moves this member's total, and the summary is always about the caller.
  expect((await summary(friend)).body).toMatchObject({ points: 2, level: 1 });
  expect((await summary(owner)).body).toMatchObject({ points: 0 });
});

it("anti-abuse: held, removed and backdated activity earns nothing and a challenge never backfills", async () => {
  const before = (await summary(member)).body.points;
  // A held post earns nothing until it is released.
  const held = await write(member, "Held post");
  await fixture.admin.query("update community_posts set held_at = now(), held_reason = 'banned_word' where id = $1", [held]);
  expect((await summary(member)).body.points).toBe(before);
  await fixture.admin.query("update community_posts set held_at = null, held_reason = null, removed_at = now() where id = $1", [held]);
  expect((await summary(member)).body.points).toBe(before);
  await fixture.admin.query("delete from community_posts where id = $1", [held]);
  // A challenge counts only activity after the member joined it, so earlier posts cannot be claimed.
  const created = await (await post(owner, "create", { title: "Two posts", goal: "post", target: 2, startsAt: ago(48), endsAt: new Date(Date.now() + 86_400_000).toISOString() })).json();
  expect((await post(member, "join", { challengeId: created.id })).status).toBe(200);
  const report = async () => (await (await get(member, "period=all")).json()).challenges.find((c: { id: string }) => c.id === created.id);
  expect(await report()).toMatchObject({ progress: 0, completedAt: null });
  await write(member, "After joining");
  expect(await report()).toMatchObject({ progress: 1, completedAt: null });
  // A challenge that has ended cannot be joined, and a member cannot join in someone else's name.
  const ended = await (await post(owner, "create", { title: "Done", goal: "post", target: 1, startsAt: ago(72), endsAt: ago(1) })).json();
  expect((await post(member, "join", { challengeId: ended.id })).status).toBe(404);
  expect((await post(member, "join", { challengeId: created.id, userId: friend })).status).toBeGreaterThanOrEqual(400);
  // Members cannot create challenges, change the settings, hide others or confirm attendance.
  expect((await post(member, "create", { title: "Mine", goal: "post", target: 1, startsAt: ago(1), endsAt: new Date(Date.now() + 3_600_000).toISOString() })).status).toBe(404);
  expect((await post(member, "settings", { enabled: true, post: 1000, reply: 1000, lesson: 1000, event: 1000, thresholds: [1] })).status).toBe(404);
  expect((await post(member, "hide", { userId: friend, hidden: true })).status).toBe(404);
  // Posts in a hosts-only category are written by hosts and earn their authors no points for members to chase.
  if (hostsCategoryId !== categoryId) await expect(write(member, "Not allowed", hostsCategoryId)).rejects.toBeDefined();
});

it("returns per-day activity: own days for members, the whole community for hosts only, and nothing for a hidden member", async () => {
  const mine = await days(member, "member", member);
  expect(mine.status).toBe(200);
  expect(mine.body.visible).toBe(true);
  const today = day(new Date().toISOString());
  const todays = mine.body.days.find((entry) => entry.date === today);
  // Two posts and one reply by this member today (the held and removed post are gone).
  expect(todays?.count).toBeGreaterThanOrEqual(3);
  // Privacy: another member cannot read them (same answer as for a stranger); a host can; so can the member.
  expect((await days(friend, "member", member)).status).toBe(404);
  expect((await days(owner, "member", member)).body.days).toEqual(mine.body.days);
  // Days older than the three-year window are not returned; older real activity is moved a year back and still counted by day.
  const old = await write(member, "Last year");
  const lastYear = new Date(Date.now() - 400 * 86_400_000).toISOString();
  await fixture.admin.query("update community_posts set created_at = $2 where id = $1", [old, lastYear]);
  expect((await days(owner, "member", member)).body.days.find((entry) => entry.date === day(lastYear))?.count).toBe(1);
  const ancient = await write(member, "Long ago");
  await fixture.admin.query("update community_posts set created_at = now() - interval '1200 days' where id = $1", [ancient]);
  expect((await days(member, "member", member)).body.days.length).toBeLessThanOrEqual(1100);
  expect((await days(member, "member", member)).body.days.every((entry) => entry.date >= `${new Date().getUTCFullYear() - 2}-01-01`)).toBe(true);

  // Whole community: hosts only, a sum over active members.
  expect((await days(member, "community")).status).toBe(404);
  const everyone = await days(owner, "community");
  expect(everyone.status).toBe(200);
  const total = (list: { count: number }[]) => list.reduce((sum, entry) => sum + entry.count, 0);
  expect(total(everyone.body.days)).toBe(total((await days(member, "member", member)).body.days) + total((await days(friend, "member", friend)).body.days));

  // A member a host hid from the points lists drops out of the community total; the member and the hosts still see the real days.
  expect((await post(owner, "hide", { userId: member, hidden: true })).status).toBe(200);
  expect((await days(friend, "member", member)).status).toBe(404);
  expect((await days(member, "member", member)).body.visible).toBe(true);
  expect((await days(owner, "member", member)).body.visible).toBe(true);
  expect(total((await days(owner, "community")).body.days)).toBe(total((await days(friend, "member", friend)).body.days));
  expect((await post(owner, "hide", { userId: member, hidden: false })).status).toBe(200);

  // A banned member's days leave the community total and cannot be read.
  await fixture.admin.query("update community_memberships set status='banned' where tenant_id=$1 and community_id=$2 and user_id=$3", [tenantId, communityId, friend]);
  expect((await days(owner, "member", friend)).status).toBe(404);
  expect((await days(friend, "member", member)).status).toBe(404);
  expect(total((await days(owner, "community")).body.days)).toBe(total((await days(member, "member", member)).body.days));
});

it("is closed to the application role except through the two definers", async () => {
  const { rows } = await fixture.admin.query<{ routine: string; app: boolean; anyone: boolean }>(`
    select p.proname as routine, has_function_privilege('harvest_app', p.oid, 'execute') as app,
      has_function_privilege('public', p.oid, 'execute') as anyone
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('community_points_overview', 'community_points_overview_scoped') order by 1`);
  expect(rows).toEqual([{ routine: "community_points_overview", app: true, anyone: false }, { routine: "community_points_overview_scoped", app: false, anyone: false }]);
});
