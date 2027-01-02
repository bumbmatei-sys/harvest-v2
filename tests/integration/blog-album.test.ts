import { describe, afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase, bothOwners } from "../database";
import { changeBlogPostState, createBlogPost, latestBlogPosts, publicBlogImage, publicBlogIndex, saveBlogPost } from "../../src/server/blog";
import { publicBlogAlbum, readAlbum, saveAlbum, type ReadStored } from "../../src/server/blog-album";
import { createCampaign } from "../../src/server/campaigns";
import { withTenant } from "../../src/server/tenancy";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// The album of a mission report (0390): who may keep it, what a visitor may read and when, hidden photo data refused, and the publishing question.
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
let spy: ReturnType<typeof noNetwork>;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));
const file = async (tenant: string, owner: string, mime = "image/png", state = "ready") => (await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status)
  select g,$1::uuid,$2,'workspaces/'||$1||'/files/'||g,'photo.png',$3,5,repeat('a',64),$4 from (select gen_random_uuid() g) x returning id`, [tenant, owner, mime, state])).rows[0].id as string;
// A clean picture, and a JPEG that still says where it was taken (a COM segment counts as hidden data).
const clean: ReadStored = async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const hidden: ReadStored = async () => new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x08, 1, 2, 3, 4, 5, 6, 0xff, 0xd9]);
let photos: string[];

async function report(title: string, campaignId?: string) {
  const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, campaignId);
  return saveBlogPost(f.db, p.owner, p.tenant, draft.id, { version: draft.version, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `${title} text.` }] }] } });
}
// Saves over the list as it is now; a manager who may not read it sends an empty `rev` and is turned away first.
const album = async (post: string, ids: string[], user = p.owner, extra: object = {}, read = clean) => {
  const rev = await readAlbum(f.db, p.owner, p.tenant, post).then((list) => list.rev);
  return saveAlbum(f.db, user, p.tenant, post, { rev, photos: ids.map((fileId, index) => ({ fileId, caption: `Photo ${index + 1}` })), ...extra }, read);
};

describe.each(bothOwners)("with %s", (_owner, ownerBypassesRowRules) => {
beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase({ migrationOwner: true, ownerBypassesRowRules });
  p = await seedPeople(f, "alb");
  photos = [await file(p.tenant, p.owner), await file(p.tenant, p.owner), await file(p.tenant, p.owner)];
}, 240_000);
afterAll(async () => { expect(spy).not.toHaveBeenCalled(); spy?.mockRestore(); await f?.close(); });

it("keeps the album to those who manage the website, in one ministry, with clean ready pictures only", async () => {
  const post = await report("Kept album");
  expect((await album(post.id, photos)).photos.map((photo) => photo.fileId)).toEqual(photos);
  // Order and captions follow the list; a photo left out is taken out.
  const again = await album(post.id, [photos[2], photos[0]]);
  expect(again.photos.map((photo) => [photo.fileId, photo.caption])).toEqual([[photos[2], "Photo 1"], [photos[0], "Photo 2"]]);
  for (const user of [p.member, p.viewer, p.outsider]) {
    expect(await status(readAlbum(f.db, user, p.tenant, post.id))).toBe(404);
    expect(await status(album(post.id, photos, user))).toBe(404);
    const rows = await withTenant(f.db, user, user === p.outsider ? p.other : p.tenant, "workspace:read", async (tx) => (await tx.execute(sql`select * from blog_album_photos`)).rows);
    expect(rows).toEqual([]);
  }
  const theirs = await file(p.other, p.outsider), pdf = await file(p.tenant, p.owner, "application/pdf"), waiting = await file(p.tenant, p.owner, "image/png", "uploaded");
  for (const bad of [theirs, pdf, waiting]) expect(await status(album(post.id, [bad]))).toBe(400);
  expect(await status(album(post.id, [await file(p.tenant, p.owner)], p.owner, {}, hidden))).toBe(400);
  expect((await readAlbum(f.db, p.owner, p.tenant, post.id)).photos).toHaveLength(2);
  expect(await status(album(post.id, Array.from({ length: 51 }, () => crypto.randomUUID())))).toBe(400);
});

it("shows only the chosen photos of a published report, never who added them, and closes at once when the article is taken back", async () => {
  const project = await createCampaign(f.db, p.owner, p.tenant, { name: "Water wells trip", type: "mission_trip" }, crypto.randomUUID());
  const post = await report("Our week in the valley", project.id);
  await album(post.id, photos);
  await f.admin.query("update blog_album_photos set chosen=false where post_id=$1 and file_id=$2", [post.id, photos[1]]);
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  expect(await publicBlogAlbum(f.db, handle, post.slug)).toBeNull();
  expect(await publicBlogImage(f.db, handle, photos[0])).toBeNull();
  // A report is asked about before it goes out.
  await expect(changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: post.version })).rejects.toMatchObject({ status: 409, details: { reason: "names_question" } });
  const live = await changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: post.version, namesChecked: true });
  const shown = await publicBlogAlbum(f.db, handle, post.slug);
  // The project's name is not public because of the link alone.
  expect(shown).toEqual({ project: null, photos: [{ id: photos[0], caption: "Photo 1" }, { id: photos[2], caption: "Photo 3" }] });
  expect(JSON.stringify(shown)).not.toContain(p.owner);
  const named = await saveBlogPost(f.db, p.owner, p.tenant, post.id, { version: live.version, title: live.title, slug: live.slug, showProject: true });
  expect((await publicBlogAlbum(f.db, handle, post.slug))!.project).toBe("Water wells trip");
  expect(await publicBlogImage(f.db, handle, photos[0])).not.toBeNull();
  expect(await publicBlogImage(f.db, handle, photos[1])).toBeNull();
  expect((await publicBlogIndex(f.db, handle))!.posts.find((card) => card.slug === post.slug)).toMatchObject({ photos: 2 });
  // Adding to a published report asks again.
  const extra = await file(p.tenant, p.owner);
  await expect(album(post.id, [...photos, extra])).rejects.toMatchObject({ status: 409 });
  expect((await album(post.id, [...photos, extra], p.owner, { namesChecked: true })).photos).toHaveLength(4);
  await changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "unpublish", version: named.version });
  expect(await publicBlogAlbum(f.db, handle, post.slug)).toBeNull();
  expect(await publicBlogImage(f.db, handle, photos[0])).toBeNull();
});

it("refuses a save made from an older list, and asks again when the article was published while the photos were read", async () => {
  const post = await report("Two tabs");
  const old = (await album(post.id, [photos[0]])).rev;
  await album(post.id, [photos[0], photos[1]]);
  await expect(saveAlbum(f.db, p.owner, p.tenant, post.id, { rev: old, photos: [{ fileId: photos[0], caption: "Late" }] }, clean)).rejects.toMatchObject({ status: 409, details: { reason: "stale" } });
  expect((await readAlbum(f.db, p.owner, p.tenant, post.id)).photos.map((photo) => [photo.fileId, photo.caption])).toEqual([[photos[0], "Photo 1"], [photos[1], "Photo 2"]]);
  const publishing: ReadStored = async (stored) => {
    await changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: post.version, namesChecked: true });
    return clean(stored);
  };
  await expect(album(post.id, [photos[0], photos[1], photos[2]], p.owner, {}, publishing)).rejects.toMatchObject({ status: 409, details: { reason: "names_question" } });
  expect((await readAlbum(f.db, p.owner, p.tenant, post.id)).photos).toHaveLength(2);
});

it("leaves the article when its project goes and the photos when their adder's account does", async () => {
  const project = await createCampaign(f.db, p.owner, p.tenant, { name: "Short trip", type: "mission_trip" }, crypto.randomUUID());
  const post = await report("Kept after", project.id);
  await album(post.id, [photos[0]]);
  await f.admin.query("delete from campaigns where tenant_id=$1 and id=$2", [p.tenant, project.id]);
  expect((await readAlbum(f.db, p.owner, p.tenant, post.id))).toMatchObject({ project: null, photos: [{ fileId: photos[0] }] });
});

it("starts a report with a place for its album, and lets the public lists show one kind or both", async () => {
  const project = await createCampaign(f.db, p.owner, p.tenant, { name: "Kinds trip", type: "mission_trip" }, crypto.randomUUID());
  const draft = await createBlogPost(f.db, p.owner, p.tenant, undefined, project.id);
  expect("content" in draft.body ? (draft.body.content ?? []).map((node) => node.type) : []).toEqual(["paragraph", "blogAlbum"]);
  const out = async (title: string, campaignId?: string) => { const post = await report(title, campaignId); return changeBlogPostState(f.db, p.owner, p.tenant, post.id, { action: "publish", version: post.version, namesChecked: true }); };
  const trip = await out("A report without photos yet", project.id), plain = await out("Just an article");
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  const slugs = async (kind?: "articles" | "reports") => (await publicBlogIndex(f.db, handle, 1, kind))!.posts.map((card) => card.slug);
  expect(await slugs("reports")).toContain(trip.slug);
  expect(await slugs("reports")).not.toContain(plain.slug);
  expect(await slugs("articles")).toContain(plain.slug);
  expect(await slugs("articles")).not.toContain(trip.slug);
  const all = (await publicBlogIndex(f.db, handle))!;
  expect(all.total).toBe(all.reports! + all.articles!);
  expect((await latestBlogPosts(f.db, p.tenant, { kind: "articles", limit: 12 })).every((card) => !card.report)).toBe(true);
  expect((await latestBlogPosts(f.db, p.tenant, { kind: "reports", slugs: [trip.slug, plain.slug] })).map((card) => card.slug)).toEqual([trip.slug]);
});

it("is a mission report only when the writer says so, and can be published with photos alone", async () => {
  const project = await createCampaign(f.db, p.owner, p.tenant, { name: "Giving trip", type: "mission_trip" }, crypto.randomUUID());
  const handle = (await f.admin.query("select handle from blog_settings where tenant_id=$1", [p.tenant])).rows[0].handle as string;
  const reports = async () => (await publicBlogIndex(f.db, handle, 1, "reports"))!.posts.map((card) => card.slug);
  // A project's article with "Make it an article", and an ordinary article with photos, stay articles.
  const plain = await report("An ordinary article with photos");
  expect(plain.kind).toBe("article");
  await album(plain.id, photos);
  await changeBlogPostState(f.db, p.owner, p.tenant, plain.id, { action: "publish", version: plain.version, namesChecked: true });
  expect(await reports()).not.toContain(plain.slug);
  const made = await createBlogPost(f.db, p.owner, p.tenant, undefined, project.id);
  expect(made.kind).toBe("report");
  const turned = await saveBlogPost(f.db, p.owner, p.tenant, made.id, { version: made.version, title: "Back to an article", slug: "back-to-an-article", kind: "article" });
  expect(turned.kind).toBe("article");
  // Photos stand for the text; a title alone does not publish.
  const bare = await createBlogPost(f.db, p.owner, p.tenant, undefined, project.id);
  const titled = await saveBlogPost(f.db, p.owner, p.tenant, bare.id, { version: bare.version, title: "Only pictures", slug: "only-pictures" });
  await expect(changeBlogPostState(f.db, p.owner, p.tenant, bare.id, { action: "publish", version: titled.version, namesChecked: true })).rejects.toMatchObject({ status: 400 });
  await album(bare.id, [photos[0]]);
  await changeBlogPostState(f.db, p.owner, p.tenant, bare.id, { action: "publish", version: titled.version, namesChecked: true });
  expect(await reports()).toContain("only-pictures");
});
});
