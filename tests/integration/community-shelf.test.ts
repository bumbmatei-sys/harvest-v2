import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { catalogItems, communityProductLinks, users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, leaveCommunity } from "../../src/server/community-joining";
import { arrangeCommunityShelf, createCatalogItem, enrolInCatalogItem, getCatalogContent, getPublicCatalogItem, listCatalog, listCommunityShelf, setCatalogState, setCommunityProductLink } from "../../src/server/free-catalog";
import { saveLanding } from "../../src/server/catalog-landing";
import { communityShelf } from "../../src/server/community-shelf";
import { withUser } from "../../src/server/tenancy";

// C13 classroom and C16 products shelf: owners choose which published items a community shows; members read only that, and a link grants nothing.
const people = ["shelf-owner", "shelf-viewer", "shelf-member", "shelf-leaver", "shelf-outsider", "shelf-other"];
const [owner, viewer, member, leaver, outsider, other] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, foreignTenant: string, circle: string, quiet: string, foreignCircle: string;
let course: string, spare: string, download: string, hiddenDraft: string, foreignCourse: string;
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const courseInput = (slug: string, title: string) => ({ kind: "course", slug, title, visibility: "unlisted", lessons: [{ title: "One", body, published: true }] });
const notFound = { status: 404 };

async function publish(user: string, workspace: string, id: string) { await setCatalogState(f.db, user, workspace, id, { version: 1, state: "published" }); }
async function open(workspace: string, id: string, user: string) {
  const { version } = await getCommunity(f.db, user, workspace, id);
  const updated = await updateCommunity(f.db, user, workspace, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, user, workspace, id, { version: updated.version, published: true });
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Shelf Ministry", "church")).tenantId;
  foreignTenant = (await createWorkspace(f.db, other, "Other Ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${viewer}@example.invalid`, "viewer");
  circle = (await createCommunity(f.db, owner, tenant, { name: "Shelf circle", slug: "shelf-circle" })).id;
  quiet = (await createCommunity(f.db, owner, tenant, { name: "Quiet circle", slug: "quiet-circle" })).id;
  foreignCircle = (await createCommunity(f.db, other, foreignTenant, { name: "Foreign circle", slug: "foreign-shelf" })).id;
  for (const id of [circle, quiet]) await open(tenant, id, owner);
  await open(foreignTenant, foreignCircle, other);
  for (const user of [member, leaver]) await enterCommunity(f.db, user, "shelf-circle", { rulesVersion: 0, adult: true });
  await enterCommunity(f.db, member, "quiet-circle", { rulesVersion: 0, adult: true });

  course = (await createCatalogItem(f.db, owner, tenant, courseInput("shelf-course", "Foundations"))).id;
  spare = (await createCatalogItem(f.db, owner, tenant, courseInput("spare-course", "Another course"))).id;
  hiddenDraft = (await createCatalogItem(f.db, owner, tenant, courseInput("draft-course", "Unpublished course"))).id;
  foreignCourse = (await createCatalogItem(f.db, other, foreignTenant, courseInput("foreign-course", "Foreign course"))).id;
  const fileId = randomUUID();
  await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status)
    values ($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'guide.pdf','application/pdf',8,repeat('a',64),'ready')`, [fileId, tenant, owner]);
  download = (await createCatalogItem(f.db, owner, tenant, { kind: "download", slug: "shelf-guide", title: "Prayer guide", visibility: "listed", fileIds: [fileId] })).id;
  for (const id of [course, spare, download]) await publish(owner, tenant, id);
  await publish(other, foreignTenant, foreignCourse);
  await setCommunityProductLink(f.db, owner, tenant, circle, course, { position: 1 });
  await setCommunityProductLink(f.db, owner, tenant, circle, download, { position: 0 });
  await setCommunityProductLink(f.db, owner, tenant, quiet, spare, { position: 0 });
});
afterAll(async () => { await f?.close(); });

it("gives owners every published item with this community's links, and nothing else", async () => {
  const shelf = await listCommunityShelf(f.db, owner, tenant, circle);
  expect(shelf.map(({ title, kind, linked }) => ({ title, kind, linked }))).toEqual([
    { title: "Prayer guide", kind: "download", linked: true }, { title: "Foundations", kind: "course", linked: true }, { title: "Another course", kind: "course", linked: false },
  ]);
  expect(shelf.some((item) => item.id === hiddenDraft)).toBe(false);
  // A ministry viewer has no catalogue rights: the same items, none shown as linked, and the link route refuses them.
  expect((await listCommunityShelf(f.db, viewer, tenant, circle)).every((item) => !item.linked)).toBe(true);
  await expect(setCommunityProductLink(f.db, viewer, tenant, circle, spare, { position: 0 })).rejects.toMatchObject(notFound);
  for (const [user, workspace, id] of [[owner, tenant, foreignCircle], [other, foreignTenant, circle], [outsider, tenant, circle], [owner, tenant, "not-a-uuid"]] as const)
    await expect(listCommunityShelf(f.db, user, workspace, id)).rejects.toMatchObject(notFound);
  await expect(setCommunityProductLink(f.db, owner, tenant, circle, foreignCourse, { position: 0 })).rejects.toMatchObject(notFound);
});

it("shows members the classroom and products of their community only, without granting access", async () => {
  const classroom = await communityShelf(f.db, member, "shelf-circle", "course");
  expect(classroom?.items).toEqual([{ id: course, kind: "course", slug: "shelf-course", title: "Foundations", summary: "", visibility: "unlisted", featured: false, enrolled: false, paid: false, priceLabel: "Free", price: null, hasCover: false }]);
  expect((await communityShelf(f.db, member, "shelf-circle", "download"))?.items.map((item) => item.slug)).toEqual(["shelf-guide"]);
  expect((await communityShelf(f.db, member, "quiet-circle", "course"))?.items.map((item) => item.slug)).toEqual(["spare-course"]);
  expect((await communityShelf(f.db, owner, "shelf-circle", "course"))?.items.map((item) => item.slug)).toEqual(["shelf-course"]);
  for (const user of [outsider, viewer, other]) expect(await communityShelf(f.db, user, "shelf-circle", "course")).toBeNull();
  expect(await communityShelf(f.db, member, "foreign-shelf", "course")).toBeNull();
  // The link is a pointer: the member enrols like anyone else, and only then sees the content and the enrolled state.
  await expect(getCatalogContent(f.db, member, "shelf-course")).rejects.toMatchObject(notFound);
  await enrolInCatalogItem(f.db, member, "shelf-course");
  expect((await communityShelf(f.db, member, "shelf-circle", "course"))?.items[0]).toMatchObject({ enrolled: true });
  expect((await communityShelf(f.db, leaver, "shelf-circle", "course"))?.items[0]).toMatchObject({ enrolled: false });
  const { rows: [lesson] } = await f.admin.query("select id, section_id from catalog_lessons where tenant_id=$1 and item_id=$2", [tenant, course]);
  const hiddenLesson = randomUUID();
  await f.admin.query("insert into catalog_lessons(tenant_id,item_id,id,title,body,position,published,section_id) values($1,$2,$3,'Draft',$4,1,false,$5)",
    [tenant, course, hiddenLesson, JSON.stringify(body), lesson.section_id]);
  await enrolInCatalogItem(f.db, leaver, "shelf-course");
  await f.admin.query("insert into catalog_progress(tenant_id,item_id,lesson_id,user_id) values($1,$2,$3,$4),($1,$2,$5,$6)",
    [tenant, course, lesson.id, leaver, hiddenLesson, member]);
  expect((await communityShelf(f.db, member, "shelf-circle", "course"))?.items[0]).toMatchObject({ lessonCount: 1, completedCount: 0 });
  expect((await communityShelf(f.db, leaver, "shelf-circle", "course"))?.items[0]).toMatchObject({ lessonCount: 1, completedCount: 1 });
  const unlinked = sql`select * from public.catalog_shelf_counts(${tenant}::uuid,${quiet}::uuid,array[${course}::uuid])`;
  const forged = sql`select * from public.catalog_shelf_counts(${tenant}::uuid,${circle}::uuid,array[${course}::uuid])`;
  await expect(withUser(f.db, member, async tx => (await tx.execute(unlinked)).rows)).resolves.toEqual([]);
  await expect(withUser(f.db, outsider, async tx => (await tx.execute(forged)).rows)).resolves.toEqual([]);

});

it("keeps raw SQL to the caller's own communities and to published shelf items", async () => {
  const seen = await withUser(f.db, member, (tx) => tx.select({ id: catalogItems.id }).from(catalogItems));
  expect(seen.map((row) => row.id).sort()).toEqual([course, spare, download].sort());
  const links = await withUser(f.db, leaver, (tx) => tx.select({ community: communityProductLinks.communityId }).from(communityProductLinks));
  expect(links.every((row) => row.community === circle)).toBe(true);
  for (const user of [outsider, other]) {
    expect(await withUser(f.db, user, (tx) => tx.select().from(catalogItems))).toEqual([]);
    expect(await withUser(f.db, user, (tx) => tx.select().from(communityProductLinks))).toEqual([]);
  }
  await expect(withUser(f.db, member, (tx) => tx.insert(communityProductLinks).values({ tenantId: tenant, communityId: circle, itemId: spare, kind: "course" }))).rejects.toThrow();
  await expect(withUser(f.db, member, (tx) => tx.update(catalogItems).set({ title: "Changed" }).returning())).resolves.toEqual([]);
  expect((await f.admin.query(`select policyname, roles::text[] as roles, cmd from pg_policies where schemaname='public'
    and policyname in ('community_shelf_member','catalog_community_shelf') order by policyname`)).rows).toEqual([
    { policyname: "catalog_community_shelf", roles: ["harvest_app"], cmd: "SELECT" }, { policyname: "community_shelf_member", roles: ["harvest_app"], cmd: "SELECT" },
  ]);
});

it("drops items that are archived or unlinked and ends a leaver's view", async () => {
  await leaveCommunity(f.db, leaver, "shelf-circle", {});
  expect(await communityShelf(f.db, leaver, "shelf-circle", "course")).toBeNull();
  expect(await withUser(f.db, leaver, (tx) => tx.select().from(communityProductLinks))).toEqual([]);
  await setCatalogState(f.db, owner, tenant, download, { version: 2, state: "archived" });
  expect((await communityShelf(f.db, member, "shelf-circle", "download"))?.items).toEqual([]);
  await setCommunityProductLink(f.db, owner, tenant, circle, course, undefined, true);
  expect((await communityShelf(f.db, member, "shelf-circle", "course"))?.items).toEqual([]);
  // A separate enrolment survives the unlink.
  await expect(getCatalogContent(f.db, member, "shelf-course")).resolves.toMatchObject({ title: "Foundations" });
});

it("shows a hidden item only to members through the shelf, and nowhere else", async () => {
  const hidden = (await createCatalogItem(f.db, owner, tenant, { ...courseInput("members-course", "Members course"), visibility: "hidden" })).id;
  await publish(owner, tenant, hidden);
  await setCommunityProductLink(f.db, owner, tenant, quiet, hidden, { position: 1 });
  // Members of the shelf's community see, enrol and open it; the public page resolves for them only.
  expect((await communityShelf(f.db, member, "quiet-circle", "course"))?.items.map((item) => [item.slug, item.visibility])).toContainEqual(["members-course", "hidden"]);
  await expect(getPublicCatalogItem(f.db, "members-course", member)).resolves.toMatchObject({ title: "Members course", kind: "course" });
  await enrolInCatalogItem(f.db, member, "members-course");
  await expect(getCatalogContent(f.db, member, "members-course")).resolves.toMatchObject({ lessons: [{ title: "One" }] });
  // Signed out, a non-member, another ministry and a ministry viewer get nothing: not the page, not enrolment, not the row.
  await expect(getPublicCatalogItem(f.db, "members-course")).rejects.toMatchObject(notFound);
  for (const user of [outsider, other, viewer]) {
    await expect(getPublicCatalogItem(f.db, "members-course", user)).rejects.toMatchObject(notFound);
    await expect(enrolInCatalogItem(f.db, user, "members-course")).rejects.toMatchObject(notFound);
    expect(await withUser(f.db, user, (tx) => tx.select({ id: catalogItems.id }).from(catalogItems))).toEqual([]);
    expect(await communityShelf(f.db, user, "quiet-circle", "course")).toBeNull();
  }
  // Discover never lists it, and the ministry's catalogue keeps showing it to staff only.
  expect((await f.admin.query("select count(*)::int n from discover_listings where resource_id=$1", [hidden])).rows).toEqual([{ n: 0 }]);
  expect((await listCatalog(f.db, owner, tenant, null)).some((item) => item.id === hidden && item.visibility === "hidden")).toBe(true);
  // A pre-set community setting does not open the definer: the caller is still not a member.
  await expect(withUser(f.db, outsider, async (tx) => {
    await tx.execute(sql`select set_config('app.community_definer_tenant', ${tenant}, true), set_config('app.catalog_tenant', ${tenant}, true)`);
    return (await tx.execute<{ data: unknown }>(sql`select public.catalog_access('members-course', 'metadata', null) as data`)).rows[0].data;
  })).resolves.toBeNull();
  // Unlinked, the hidden item is gone even for the enrolled member: it is seen only through a shelf.
  await setCommunityProductLink(f.db, owner, tenant, quiet, hidden, undefined, true);
  await expect(getCatalogContent(f.db, member, "members-course")).rejects.toMatchObject(notFound);
  await expect(getPublicCatalogItem(f.db, "members-course", member)).rejects.toMatchObject(notFound);
});

it("orders a shelf and keeps one featured item per community and shelf", async () => {
  const extra = (await createCatalogItem(f.db, owner, tenant, courseInput("third-course", "Third course"))).id;
  await publish(owner, tenant, extra);
  await setCommunityProductLink(f.db, owner, tenant, quiet, extra, { position: 2 });
  expect((await communityShelf(f.db, member, "quiet-circle", "course"))?.items.map((item) => item.id)).toEqual([spare, extra]);
  await expect(arrangeCommunityShelf(f.db, owner, tenant, quiet, { kind: "course", order: [extra, spare], featured: spare })).resolves.toEqual({ order: [extra, spare], featured: spare });
  const shelf = (await communityShelf(f.db, member, "quiet-circle", "course"))!.items;
  expect(shelf.map((item) => [item.id, item.featured])).toEqual([[spare, true], [extra, false]]);
  expect((await listCommunityShelf(f.db, owner, tenant, quiet)).filter((item) => item.linked).map((item) => [item.id, item.featured, item.position]))
    .toEqual([[spare, true, 1], [extra, false, 0]]);
  // The order must name exactly this shelf's items; the featured item must be on it.
  for (const input of [{ kind: "course", order: [spare], featured: null }, { kind: "course", order: [extra, spare], featured: download },
    { kind: "download", order: [extra, spare], featured: null }, { kind: "course", order: [spare, spare], featured: null }])
    await expect(arrangeCommunityShelf(f.db, owner, tenant, quiet, input)).rejects.toBeTruthy();
  await expect(arrangeCommunityShelf(f.db, viewer, tenant, quiet, { kind: "course", order: [spare, extra], featured: null })).rejects.toMatchObject(notFound);
  await expect(arrangeCommunityShelf(f.db, other, foreignTenant, quiet, { kind: "course", order: [spare, extra], featured: null })).rejects.toMatchObject(notFound);
  // Moving the feature clears the old one; the database refuses a second featured item and a link whose kind differs from its item.
  await arrangeCommunityShelf(f.db, owner, tenant, quiet, { kind: "course", order: [extra, spare], featured: extra });
  expect((await f.admin.query("select item_id from community_product_links where community_id=$1 and featured", [quiet])).rows).toEqual([{ item_id: extra }]);
  await expect(f.admin.query("update community_product_links set featured=true where community_id=$1 and item_id=$2", [quiet, spare])).rejects.toMatchObject({ code: "23505" });
  await expect(f.admin.query("update community_product_links set kind='download' where community_id=$1 and item_id=$2", [quiet, spare])).rejects.toMatchObject({ code: "23503" });
  await expect(withUser(f.db, member, (tx) => tx.update(communityProductLinks).set({ featured: true }).returning())).resolves.toEqual([]);
});

it("shows sale and regular prices on staff cards, and no amount on a member's", async () => {
  const now = Date.now();
  const id = (await createCatalogItem(f.db, owner, tenant, courseInput("priced-course", "Priced course"))).id;
  await publish(owner, tenant, id);
  await setCommunityProductLink(f.db, owner, tenant, quiet, id, { position: 20 });
  await saveLanding(f.db, owner, tenant, id, { version: 0, price: { cents: 2900, currency: "USD" },
    sale: { cents: 1900, startsAt: new Date(now - 86_400_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString() } });
  const staffCard = async () => (await listCatalog(f.db, owner, tenant, null)).find(item => item.id === id);
  const viewerCard = async () => (await listCatalog(f.db, viewer, tenant, null)).find(item => item.id === id);
  const memberCard = async () => (await communityShelf(f.db, member, "quiet-circle", "course"))?.items.find(item => item.id === id);
  for (const read of [staffCard, viewerCard]) {
    expect(await read()).toMatchObject({ paid: true, priceLabel: "$19", price: { cents: 1900, oldCents: 2900 } });
  }
  expect(await memberCard()).toMatchObject({ paid: true, priceLabel: "", price: null });
  await f.admin.query("update catalog_landings set sale_starts_at = now() - interval '2 days', sale_ends_at = now() - interval '1 day' where item_id = $1", [id]);
  for (const read of [staffCard, viewerCard]) {
    expect(await read()).toMatchObject({ paid: true, priceLabel: "$29", price: { cents: 2900, oldCents: null } });
  }
});

it("prices a whole shelf in one call with the same rule as the item metadata", async () => {
  const now = Date.now();
  const priced: string[] = [];
  for (const [slug, visibility] of [["batch-unlisted", "unlisted"], ["batch-hidden", "hidden"], ["batch-community", "community"]] as const) {
    const id = (await createCatalogItem(f.db, owner, tenant, { ...courseInput(slug, slug), visibility })).id;
    await publish(owner, tenant, id);
    await setCommunityProductLink(f.db, owner, tenant, quiet, id, { position: 30 + priced.length });
    await saveLanding(f.db, owner, tenant, id, { version: 0, price: { cents: 1500, currency: "EUR" },
      sale: { cents: 900, startsAt: new Date(now - 86_400_000).toISOString(), endsAt: new Date(now + 86_400_000).toISOString() } });
    priced.push(id);
  }
  const ids = [...priced, hiddenDraft, foreignCourse];
  const batch = (user: string, community: string) => withUser(f.db, user, async (tx) => (await tx.execute<{ prices: Record<string, unknown> }>(sql`
    select public.catalog_shelf_prices(${tenant}::uuid, ${community}::uuid, ${sql.param(ids)}::uuid[]) as prices`)).rows[0].prices);
  const slugs = (await f.admin.query<{ id: string; slug: string }>("select id, slug from catalog_items where id = any($1)", [ids])).rows;
  const single = (user: string) => withUser(f.db, user, async (tx) => {
    const out: Record<string, unknown> = {};
    for (const { id, slug } of slugs) {
      const { rows: [row] } = await tx.execute<{ price: unknown }>(sql`select public.catalog_access(${slug}, 'metadata')->'price' as price`);
      if (row?.price) out[id] = row.price;
    }
    return out;
  });
  // A member sees every price; an outsider only the unlisted one, exactly as the per-item metadata answers.
  const memberPrices = await batch(member, quiet);
  expect(Object.keys(memberPrices).sort()).toEqual([...priced].sort());
  expect(await single(member)).toEqual(memberPrices);
  expect(memberPrices[priced[1]]).toMatchObject({ currency: "EUR", cents: 900, oldCents: 1500 });
  const outsiderPrices = await batch(outsider, quiet);
  expect(Object.keys(outsiderPrices)).toEqual([priced[0]]);
  expect(await single(outsider)).toEqual(outsiderPrices);
  // Another community's id never widens the answer, and the shelf says there is a price without the amount.
  expect(Object.keys(await batch(outsider, foreignCircle))).toEqual([]);
  const shelf = await communityShelf(f.db, member, "quiet-circle", "course");
  for (const id of priced) expect(shelf?.items.find(item => item.id === id)).toMatchObject({ paid: true, price: null, priceLabel: "" });
  // Empty and oversized lists answer nothing.
  await expect(withUser(f.db, member, async (tx) => (await tx.execute<{ prices: unknown }>(sql`
    select public.catalog_shelf_prices(${tenant}::uuid, ${quiet}::uuid, array[]::uuid[]) as prices`)).rows[0].prices)).resolves.toEqual({});
  const oversized = [...priced, ...Array.from({ length: 201 - priced.length }, () => randomUUID())];
  await expect(withUser(f.db, member, async (tx) => (await tx.execute<{ prices: unknown }>(sql`
    select public.catalog_shelf_prices(${tenant}::uuid, ${quiet}::uuid, ${sql.param(oversized)}::uuid[]) as prices`)).rows[0].prices)).resolves.toEqual({});
});
