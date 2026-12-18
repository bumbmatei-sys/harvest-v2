import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity, getCommunity, listCategories, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { savePost } from "../../src/server/community-forum";
import { saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { searchCommunity } from "../../src/server/community-search";
import { withUser } from "../../src/server/tenancy";
import { sql } from "drizzle-orm";

// The phone community search: members, posts (any page) and events of this community only, nothing for people who cannot read it. Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, club: string, other: string, general: string;
const people = ["s-owner", "s-one", "s-banned", "s-stranger"];
const body = (text: string) => ({ type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] }, { type: "paragraph", content: [{ type: "text", text }] }] });
async function publish(name: string, slug: string) {
  const id = (await createCommunity(f.db, "s-owner", tenant, { name, slug })).id;
  const { version } = await getCommunity(f.db, "s-owner", tenant, id);
  const updated = await updateCommunity(f.db, "s-owner", tenant, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, "s-owner", tenant, id, { version: updated.version, published: true });
  return id;
}
async function event(title: string, community: string) {
  const id = randomUUID(), now = Date.now();
  await saveEvent(f.db, "s-owner", tenant, id, { title, timeZone: "UTC", startsAt: new Date(now + 3600_000).toISOString(), endsAt: new Date(now + 7200_000).toISOString(), version: 0 });
  await setEventPlacement(f.db, "s-owner", tenant, id, community, true);
  await transitionEvent(f.db, "s-owner", tenant, id, { version: 1, action: "publish" });
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id === "s-banned" ? "Zed Banned" : `Name ${id}`, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "s-owner", "Search ministry", "church")).tenantId;
  club = await publish("Search club", "search-club");
  other = await publish("Other club", "search-other");
  for (const user of ["s-one", "s-banned"]) await enterCommunity(f.db, user, "search-club", { rulesVersion: 0, adult: true });
  await f.admin.query("update community_memberships set status='banned' where community_id=$1 and user_id='s-banned'", [club]);
  general = (await listCategories(f.db, "s-owner", tenant, club))[0].id;
  await savePost(f.db, "s-owner", "search-club", { categoryId: general, title: "Oldest harvest post", body: body("Needle text") });
  for (let i = 0; i < 25; i++) await savePost(f.db, "s-owner", "search-club", { categoryId: general, title: `Filler ${i}`, body: body("Other") });
  await event("Harvest supper", club);
  await event("Harvest elsewhere", other);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("finds an older post, this community's events only, and never banned members", async () => {
  const found = await searchCommunity(f.db, "s-one", "search-club", "harvest");
  expect(found.posts.map((p) => p.title)).toContain("Oldest harvest post");
  expect(found.events.map((e) => e.title)).toEqual(["Harvest supper"]);
  expect((await searchCommunity(f.db, "s-one", "search-club", "zed")).members).toEqual([]);
  expect((await searchCommunity(f.db, "s-one", "search-club", "name s-")).members.map((m) => m.name)).not.toContain("Zed Banned");
});

it("returns nothing to a stranger and to a short query", async () => {
  expect((await searchCommunity(f.db, "s-stranger", "search-club", "harvest").catch(() => ({ events: [], posts: [] }))).events).toEqual([]);
  expect((await searchCommunity(f.db, "s-one", "search-club", "h")).events).toEqual([]);
});

it("finds events only through a live source and only when published", async () => {
  const events = async (user: string) => (await withUser(f.db, user, async (tx) => (await tx.execute<{ v: { title: string }[] }>(sql`select public.community_search_events('search-club', 'supper') as v`)).rows[0].v)).map((e) => e.title);
  expect(await events("s-one")).toEqual(["Harvest supper"]);
  // A member whose access was revoked has no event source: the search finds nothing (the route answers not found before it gets here).
  await f.admin.query("insert into users(id,name,email,email_verified) values('s-revoked','Revoked','s-revoked@example.invalid',true)");
  await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values($1,$2,'s-revoked','member','active')", [tenant, club]);
  await f.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source,revoked_at) values($1,'s-revoked','community',$2,'admin_grant',now())", [tenant, club]);
  expect(await events("s-revoked")).toEqual([]);
  await expect(searchCommunity(f.db, "s-revoked", "search-club", "supper")).rejects.toMatchObject({ status: 404 });
  // An event with no publication time is not listed, as in the member event list.
  await f.admin.query("update events set published_at = null where title = 'Harvest supper'");
  expect(await events("s-one")).toEqual([]);
  await f.admin.query("update events set published_at = now() where title = 'Harvest supper'");
});

it("leaves the events tenant setting as it found it", async () => {
  const result = await withTenantValue();
  expect(result).toBe("kept");
});

async function withTenantValue() {
  return withUser(f.db, "s-one", async (tx) => {
    await tx.execute(sql`select set_config('app.events_tenant', 'kept', true)`);
    await tx.execute(sql`select public.community_search_events('search-club', 'supper')`);
    return (await tx.execute<{ v: string }>(sql`select current_setting('app.events_tenant', true) as v`)).rows[0].v;
  });
}
