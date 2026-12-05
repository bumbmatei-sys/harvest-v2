import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { activeMemberCounts, createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { changeListing } from "../../src/server/discover/owner";
import { decideReview } from "../../src/server/discover/platform";
import { recommendDiscover, searchDiscover } from "../../src/server/discover/public";
import { publicCreatorPage } from "../../src/server/creator-page";

// Cover images on course and product cards (Discover and the creator page), and the owner's member counts for "Who can open this". Synthetic data only.
const owner = "cv-owner", viewer = "cv-viewer", reviewer = "cv-platform", people = Array.from({ length: 6 }, (_, index) => `cv-member-${index}`);
const deps = { enabled: true, now: () => new Date() };
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const lesson = { title: "Lesson", body, published: true };
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, covered: string, plain: string, big: string, small: string, empty: string, coverId: string;

async function file(name: string, mime: string) {
  const id = randomUUID();
  await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,$5,$6,8,repeat('a',64),'ready')", [id, tenant, owner, `workspaces/${tenant}/files/${id}`, name, mime]);
  return id;
}
async function approve(id: string) {
  const control = async () => (await f.admin.query("select version from discover_controls where resource_type='course' and resource_id=$1", [id])).rows[0];
  await changeListing(f.db, owner, tenant, "course", id, { version: (await control())?.version ?? 0, optIn: true }, deps);
  expect(await decideReview(f.workerPool, { tenantId: tenant, type: "course", id, version: (await control()).version, reviewer }, { decision: "approve" })).toBe("approved");
}
async function course(slug: string, coverFileId?: string) {
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", title: `Course ${slug}`, slug, summary: "Learn", visibility: "public", lessons: [lesson], coverFileId });
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });
  await approve(item.id);
  return item.id;
}
async function community(slug: string) {
  const id = (await createCommunity(f.db, owner, tenant, { name: `Circle ${slug}`, slug })).id;
  const v = await getCommunity(f.db, owner, tenant, id);
  await updateCommunity(f.db, owner, tenant, id, { version: v.version, allowOpen: true, visibility: "listed" });
  await publishCommunity(f.db, owner, tenant, id, { version: (await getCommunity(f.db, owner, tenant, id)).version, published: true });
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, viewer, reviewer, ...people].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Cover Ministry", "creator")).tenantId;
  await putMember(f.db, owner, tenant, `${viewer}@example.invalid`, "member");
  coverId = await file("cover.png", "image/png");
  covered = await course("covered-course", coverId);
  plain = await course("plain-course");
  big = await community("big-circle"); small = await community("small-circle"); empty = await community("empty-circle");
  for (const person of people) await enterCommunity(f.db, person, "big-circle", { rulesVersion: 0, adult: true });
  for (const person of people.slice(0, 2)) await enterCommunity(f.db, person, "small-circle", { rulesVersion: 0, adult: true });
}, 180_000);
afterAll(async () => { await f?.close(); });

it("gives a course card its cover address only when the item has a cover, in search, recommendations and the creator page", async () => {
  const cover = `/api/catalog/covered-course/cover`;
  const search = await searchDiscover(f.db, new URLSearchParams({ type: "course" }), deps);
  expect(search.items.find((item) => item.id === covered)?.coverUrl).toBe(cover);
  expect(search.items.find((item) => item.id === plain)?.coverUrl ?? null).toBeNull();
  const picks = await recommendDiscover(f.db, null, "course", deps, 8);
  expect(picks.items.find((item) => item.id === covered)?.coverUrl).toBe(cover);
  expect(picks.items.find((item) => item.id === plain)?.coverUrl ?? null).toBeNull();
  const page = await publicCreatorPage(f.db, tenant, { type: "course" });
  expect(page.items.find((item) => item.id === covered)?.coverUrl).toBe(cover);
  expect(page.items.find((item) => item.id === plain)?.coverUrl ?? null).toBeNull();
  // The address answers: the route's own rule is the same database function.
  const { rows } = await f.db.execute<{ data: unknown }>((await import("drizzle-orm")).sql`select public.catalog_assets('covered-course','cover',null::uuid,null::uuid) as data`);
  expect(rows[0].data).not.toBeNull();
});

it("returns active member counts for the owner, withholding a count of 1 to 4", async () => {
  const counts = await activeMemberCounts(f.db, owner, tenant, [big, small, empty, "not-a-uuid"]);
  // The creator is a member of each community they create: 7 and 5 or more are shown; 3 and 1 are withheld.
  expect(counts).toEqual({ [big]: 7, [small]: null, [empty]: null });
});

it("refuses the counts to a plain member and to someone outside the ministry", async () => {
  await expect(activeMemberCounts(f.db, viewer, tenant, [big])).rejects.toMatchObject({ status: 403 });
  await expect(activeMemberCounts(f.db, reviewer, tenant, [big])).rejects.toMatchObject({ status: expect.any(Number) });
});
