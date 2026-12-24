import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { createCatalogItem, setCatalogState, setCommunityProductLink } from "../../src/server/free-catalog";
import { changeListing } from "../../src/server/discover/owner";
import { decideReview, setMinistryStanding } from "../../src/server/discover/platform";
import { searchDiscover } from "../../src/server/discover/public";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { decodeCreatorCursor, discoverListingId, encodeCreatorCursor, moreFromCreator, publicAuthorPage, publicCreatorPage } from "../../src/server/creator-page";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

const owner = "cp-owner", admin = "cp-admin", other = "cp-other", quiet = "cp-quiet", reviewer = "cp-platform";
const deps = { enabled: true, now: () => new Date() };
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const lesson = { title: "Lesson", body, published: true };
const missing = { status: 404 };
const cardKeys = ["admission", "audience", "category", "coverUrl", "free", "hostName", "id", "language", "name", "pricing", "slug", "summary", "type", "updatedAt"];
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, outside: string, empty: string, profileOnly: string, fileId: string;
let circle: string, course1: string, course2: string, product: string, pending: string, unlisted: string, members: string, draft: string, foreignCourse: string;

const control = async (type: string, id: string) => (await f.admin.query("select version from discover_controls where resource_type=$1 and resource_id=$2", [type, id])).rows[0];
async function approve(scope: string, user: string, type: "community" | "course" | "product", id: string) {
  if (type !== "community") await changeListing(f.db, user, scope, type, id, { version: (await control(type, id))?.version ?? 0, optIn: true }, deps);
  expect(await decideReview(f.workerPool, { tenantId: scope, type, id, version: (await control(type, id)).version, reviewer }, { decision: "approve" })).toBe("approved");
}
async function course(scope: string, user: string, slug: string, visibility = "listed", publish = true) {
  const item = await createCatalogItem(f.db, user, scope, { kind: "course", title: `Course ${slug}`, slug, summary: "Learn together", visibility, lessons: [lesson] });
  if (publish) await setCatalogState(f.db, user, scope, item.id, { version: item.version, state: "published" });
  return item.id;
}
async function community(scope: string, user: string, slug: string) {
  const id = (await createCommunity(f.db, user, scope, { name: `Circle ${slug}`, slug, tagline: "A place to grow" })).id;
  const v = (await getCommunity(f.db, user, scope, id)).version;
  await updateCommunity(f.db, user, scope, id, { version: v, allowOpen: true, visibility: "listed", rulesList: ["Be kind."], description: "Weekly study.", discoverOptIn: true });
  await publishCommunity(f.db, user, scope, id, { version: (await getCommunity(f.db, user, scope, id)).version, published: true });
  return id;
}
const ids = (items: { id: string }[]) => items.map(i => i.id).sort();

// Authors are named only with their own yes (tested in authors and landing-author): here everyone says it and is chosen for what they made.
const allSayYes = async () => {
  await f.admin.query("insert into workspace_authors (tenant_id, user_id, shown) select tenant_id, user_id, true from workspace_members on conflict (tenant_id, user_id) do update set shown = true");
  await f.admin.query("update catalog_items set author_user_id = created_by where author_user_id is null and created_by is not null");
};

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, admin, other, quiet, reviewer].map(id => ({ id, name: id === admin ? "Ada Author" : id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Creator Ministry", "creator")).tenantId;
  outside = (await createWorkspace(f.db, other, "Other Ministry", "church")).tenantId;
  empty = (await createWorkspace(f.db, quiet, "Quiet Ministry", "church")).tenantId;
  profileOnly = (await createLegacyWorkspace(f.db, other, "Profile Ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${admin}@example.invalid`, "admin");
  await saveMinistryProfile(f.db, other, profileOnly, { version: 0, published: true, fields: { name: { value: "Profile Ministry Page", visibility: "public" } } });
  fileId = randomUUID();
  await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'guide.pdf','application/pdf',8,repeat('a',64),'ready')",
    [fileId, tenant, owner, `workspaces/${tenant}/files/${fileId}`]);

  circle = await community(tenant, owner, "creator-circle");
  await approve(tenant, owner, "community", circle);
  course1 = await course(tenant, owner, "creator-course-one");
  await approve(tenant, owner, "course", course1);
  course2 = await course(tenant, admin, "creator-course-two", "public");
  await approve(tenant, owner, "course", course2);
  const download = await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: "creator-guide", title: "Creator guide", visibility: "listed", fileIds: [fileId] });
  await setCatalogState(f.db, owner, tenant, download.id, { version: download.version, state: "published" });
  product = download.id;
  await approve(tenant, owner, "product", product);
  // Opted in but never approved, link-only, members-only and draft items never reach the public page.
  pending = await course(tenant, owner, "creator-pending");
  await changeListing(f.db, owner, tenant, "course", pending, { version: (await control("course", pending))?.version ?? 0, optIn: true }, deps);
  unlisted = await course(tenant, owner, "creator-unlisted", "unlisted");
  members = await course(tenant, owner, "creator-members", "community");
  await setCommunityProductLink(f.db, owner, tenant, circle, members, { position: 0 });
  draft = await course(tenant, owner, "creator-draft", "listed", false);
  foreignCourse = await course(outside, other, "other-ministry-course");
  await approve(outside, other, "course", foreignCourse);
  await allSayYes();
}, 180_000);
afterAll(async () => { await f?.close(); });

it("lists exactly the ministry's approved public listings, with counts, sanitized cards and the same set Discover shows", async () => {
  const page = await publicCreatorPage(f.db, tenant, {});
  expect(page.name).toBe("Creator Ministry");
  expect(page.profile).toBeNull();
  expect(page.counts).toEqual({ community: 1, course: 2, product: 1 });
  expect(ids(page.items)).toEqual([circle, course1, course2, product].sort());
  for (const card of page.items) expect(Object.keys(card).sort()).toEqual(cardKeys);
  expect(JSON.stringify(page)).not.toContain(tenant);
  expect(JSON.stringify(page)).not.toMatch(/tenant|email|member_id|enrol/i);
  expect(page.next).toBeNull();
  // Parity with Discover search: the page shows what Discover shows for this host, nothing more.
  const discover = await searchDiscover(f.db, new URLSearchParams(), deps);
  expect(ids(discover.items.filter(i => i.hostName === "Creator Ministry"))).toEqual(ids(page.items));
  for (const hidden of [pending, unlisted, members, draft, foreignCourse]) expect(ids(page.items)).not.toContain(hidden);
});

it("filters by type and pages with an opaque cursor, newest change first", async () => {
  const courses = await publicCreatorPage(f.db, tenant, { type: "course" });
  expect(ids(courses.items)).toEqual([course1, course2].sort());
  expect(courses.counts.community).toBe(1);
  const first = await publicCreatorPage(f.db, tenant, { limit: "1" });
  expect(first.items).toHaveLength(1);
  expect(first.next).toBeTruthy();
  const seen = [...first.items];
  let next = first.next;
  while (next) {
    const more = await publicCreatorPage(f.db, tenant, { limit: "1", cursor: next });
    seen.push(...more.items);
    next = more.next;
  }
  expect(ids(seen)).toEqual([circle, course1, course2, product].sort());
  const times = seen.map(i => Date.parse(i.updatedAt));
  expect([...times].sort((x, y) => y - x)).toEqual(times);
  await expect(publicCreatorPage(f.db, tenant, { type: "event" })).rejects.toMatchObject({ status: 400 });
  await expect(publicCreatorPage(f.db, tenant, { cursor: "not-a-cursor" })).rejects.toMatchObject({ status: 400 });
  await expect(publicCreatorPage(f.db, tenant, { extra: "1" })).rejects.toMatchObject({ status: 400 });
  const cursor = encodeCreatorCursor({ updatedAt: "2026-12-01T22:00:00.123456+00:00", id: course1 });
  expect(decodeCreatorCursor(cursor)).toEqual({ at: "2026-12-01T22:00:00.123456+00:00", id: course1 });
});

it("answers 404 for an empty, unknown or malformed ministry, and shows a published profile on its own", async () => {
  await expect(publicCreatorPage(f.db, empty, {})).rejects.toMatchObject(missing);
  await expect(publicCreatorPage(f.db, randomUUID(), {})).rejects.toMatchObject(missing);
  await expect(publicCreatorPage(f.db, "not-a-uuid", {})).rejects.toMatchObject(missing);
  const profile = await publicCreatorPage(f.db, profileOnly, {});
  expect(profile).toMatchObject({ name: "Profile Ministry Page", counts: { community: 0, course: 0, product: 0 }, items: [], next: null });
  expect(profile.profile?.fields.name).toBe("Profile Ministry Page");
});

it("shows one author's public items, and answers 404 for an author with nothing public", async () => {
  const ada = await publicAuthorPage(f.db, tenant, admin, {});
  expect(ada.author).toEqual({ id: admin, name: "Ada Author" });
  expect(ada.items.map(i => i.id)).toEqual([course2]);
  const mine = await publicAuthorPage(f.db, tenant, owner, { limit: "1" });
  expect(mine.items).toHaveLength(1);
  expect(mine.next).toBeTruthy();
  const rest = await publicAuthorPage(f.db, tenant, owner, { limit: "1", after: mine.next! });
  expect(rest.author).toEqual({ id: owner, name: owner });
  // The owner's public items are one course and one download; drafts, link-only, members-only and unapproved ones are left out.
  const all = await publicAuthorPage(f.db, tenant, owner, {});
  expect(ids(all.items)).toEqual([course1, product].sort());
  for (const [scope, user] of [[tenant, other], [tenant, "no-such-person"], [outside, admin], [empty, quiet], [randomUUID(), owner], ["bad", owner]])
    await expect(publicAuthorPage(f.db, scope, user, {})).rejects.toMatchObject(missing);
  await expect(publicAuthorPage(f.db, tenant, admin, { after: "x" })).rejects.toMatchObject({ status: 400 });
});

it("offers more from the creator only under items anyone may open, never the item itself or another ministry's", async () => {
  const more = await moreFromCreator(f.db, "creator-course-one", {});
  expect(ids(more.items)).toEqual([circle, course2, product].sort());
  expect(JSON.stringify(more)).not.toContain(tenant);
  expect((await moreFromCreator(f.db, "creator-course-one", { limit: "1" })).items).toHaveLength(1);
  // A link-only item is open by its link, so it may show the creator's public listings.
  expect(ids((await moreFromCreator(f.db, "creator-unlisted", {})).items)).toEqual([circle, course1, course2, product].sort());
  expect(ids((await moreFromCreator(f.db, "other-ministry-course", {})).items)).toEqual([]);
  for (const slug of ["creator-members", "creator-draft", "no-such-course", "BAD SLUG"])
    await expect(moreFromCreator(f.db, slug, {})).rejects.toMatchObject(missing);
  // An item's own photo is on its entry, as on the ministry's page; without one there is none.
  const photo = randomUUID();
  await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'cover.jpg','image/jpeg',8,repeat('b',64),'ready')",
    [photo, tenant, owner, `workspaces/${tenant}/files/${photo}`]);
  await f.admin.query("update catalog_items set cover_file_id=$1 where id=$2", [photo, course2]);
  const pictured = (await moreFromCreator(f.db, "creator-course-one", {})).items;
  expect(pictured.find((entry) => entry.id === course2)?.coverUrl).toBe("/api/catalog/creator-course-two/cover");
  expect(pictured.find((entry) => entry.id === product)?.coverUrl ?? null).toBeNull();
  await expect(moreFromCreator(f.db, "creator-course-one", { limit: "99" })).rejects.toMatchObject({ status: 400 });
});

it("finds one item's Discover listing by its address, under Discover's own rule", async () => {
  expect(await discoverListingId(f.db, "creator-course-one")).toBe(course1);
  expect(await discoverListingId(f.db, "creator-course-two")).toBe(course2);
  expect(await discoverListingId(f.db, "creator-guide")).toBe(product);
  for (const slug of ["creator-pending", "creator-unlisted", "creator-members", "creator-draft", "creator-circle", "no-such-course", "BAD SLUG"]) expect(await discoverListingId(f.db, slug)).toBeNull();
});

it("blanks every flag it sets, holds no table grant, and is not open to the worker role", async () => {
  await f.db.transaction(async tx => {
    await tx.execute(sql`select public.creator_listings(${tenant}::uuid, null, null, null, 5)`);
    await tx.execute(sql`select public.catalog_more_from_creator('creator-course-one', 5)`);
    await tx.execute(sql`select public.catalog_discover_id('creator-course-one')`);
    const { rows: [flags] } = await tx.execute<Record<string, string | null>>(sql`select current_setting('app.discover_read', true) as d,
      current_setting('app.catalog_slug', true) as s, current_setting('app.catalog_tenant', true) as t`);
    for (const value of Object.values(flags)) expect(value ?? "").toBe("");
  });
  const { rows } = await f.admin.query(`select p.proname, p.prosecdef, has_function_privilege('harvest_app', p.oid, 'execute') app,
    has_function_privilege('harvest_worker', p.oid, 'execute') worker, has_function_privilege('public', p.oid, 'execute') anyone, p.proconfig
    from pg_proc p where p.proname in ('catalog_discover_id','creator_visible_listings','creator_listings','catalog_more_from_creator') order by p.proname`);
  expect(rows.map(r => [r.proname, r.prosecdef, r.app, r.worker, r.anyone])).toEqual([
    ["catalog_discover_id", true, true, false, false],
    ["catalog_more_from_creator", true, true, false, false],
    ["creator_listings", true, true, false, false],
    ["creator_visible_listings", false, false, false, false],
  ]);
  for (const r of rows) expect(r.proconfig).toEqual(["search_path=pg_catalog, pg_temp"]);
  // The app role cannot call the helper directly.
  await expect(f.db.execute(sql`select * from public.creator_visible_listings(${tenant}::uuid)`)).rejects.toThrow();
});

it("hides everything while the ministry is suspended, and is off in production", async () => {
  await setMinistryStanding(f.workerPool, tenant, true, reviewer, "Under review");
  await expect(publicCreatorPage(f.db, tenant, {})).rejects.toMatchObject(missing);
  expect((await moreFromCreator(f.db, "creator-course-one", {})).items).toEqual([]);
  expect(await discoverListingId(f.db, "creator-course-one")).toBeNull();
  await expect(publicAuthorPage(f.db, tenant, owner, {})).rejects.toMatchObject(missing);
  await setMinistryStanding(f.workerPool, tenant, false, reviewer, null);
  expect((await publicCreatorPage(f.db, tenant, {})).items).toHaveLength(4);
  vi.stubEnv("VERCEL_ENV", "production");
  try {
    await expect(publicCreatorPage(f.db, tenant, {})).rejects.toMatchObject(missing);
    await expect(publicAuthorPage(f.db, tenant, owner, {})).rejects.toMatchObject(missing);
    await expect(moreFromCreator(f.db, "creator-course-one", {})).rejects.toMatchObject(missing);
  } finally { vi.unstubAllEnvs(); }
});

it("drops an approved item that later drifts, with its Discover row still in place", async () => {
  // Five approved, listed courses; each then drifts one way the rule must catch, without anyone removing the projection row.
  const drift = { stale: "", optedOut: "", members: "", unlisted: "", archived: "" };
  for (const key of Object.keys(drift) as (keyof typeof drift)[]) {
    drift[key] = await course(tenant, owner, `creator-drift-${key.toLowerCase()}`);
    await approve(tenant, owner, "course", drift[key]);
  }
  await allSayYes();
  const before = await publicCreatorPage(f.db, tenant, { type: "course" });
  for (const id of Object.values(drift)) expect(ids(before.items)).toContain(id);

  await f.admin.query("update discover_listings set content_hash = repeat('b', 64) where resource_type = 'course' and resource_id = $1", [drift.stale]);
  await f.admin.query("update discover_controls set owner_opt_in = false where resource_type = 'course' and resource_id = $1", [drift.optedOut]);
  await f.admin.query("update catalog_items set visibility = 'community' where id = $1", [drift.members]);
  await f.admin.query("update catalog_items set visibility = 'unlisted' where id = $1", [drift.unlisted]);
  await f.admin.query("update catalog_items set state = 'archived' where id = $1", [drift.archived]);
  const { rows } = await f.admin.query("select resource_id from discover_listings where resource_type = 'course' and resource_id = any($1::uuid[])", [Object.values(drift)]);
  expect(rows).toHaveLength(5);

  const page = await publicCreatorPage(f.db, tenant, {});
  const author = await publicAuthorPage(f.db, tenant, owner, {});
  const more = await moreFromCreator(f.db, "creator-course-one", { limit: "12" });
  for (const id of Object.values(drift)) {
    expect(ids(page.items)).not.toContain(id);
    expect(ids(author.items)).not.toContain(id);
    expect(ids(more.items)).not.toContain(id);
  }
  expect(page.counts).toEqual({ community: 1, course: 2, product: 1 });
  const discover = await searchDiscover(f.db, new URLSearchParams(), deps);
  expect(ids(discover.items.filter(i => i.hostName === "Creator Ministry"))).toEqual(ids(page.items));
});
