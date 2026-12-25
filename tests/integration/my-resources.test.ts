import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCatalogItem, enrolInCatalogItem, getCatalogDraft, setCatalogState } from "../../src/server/free-catalog";
import { getMyResource, listMyResources } from "../../src/server/my-resources";

// FA-7 Library > Resources: only the caller's own enrolled courses' published-lesson files and owned downloads' files; never another person's,
// an unpurchased item's, a draft lesson's or an item whose access ended.
const people = ["mr-owner", "mr-other-owner", "mr-learner", "mr-peer", "mr-outsider"];
const [owner, otherOwner, learner, peer, outsider] = people;
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const ids: Record<string, string> = {};

async function file(scope: string, user: string, name: string, mime: string, size = 2048) {
  const id = randomUUID();
  await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,$5,$6,$7,repeat('a',64),'ready')",
    [id, scope, user, `workspaces/${scope}/files/${id}`, name, mime, size]);
  return id;
}
async function publish(by: string, scope: string, input: Record<string, unknown>) {
  const item = await createCatalogItem(f.db, by, scope, input);
  await setCatalogState(f.db, by, scope, item.id, { version: item.version, state: "published" });
  return item.id;
}
const keys = async (user: string) => (await listMyResources(f.db, user)).map((row) => row.key).sort();

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Resources Ministry", "church")).tenantId;
  otherTenant = (await createWorkspace(f.db, otherOwner, "Other Resources Ministry", "church")).tenantId;
  ids.workbook = await file(tenant, owner, "workbook.pdf", "application/pdf", 3072);
  ids.photo = await file(tenant, owner, "map.png", "image/png");
  ids.hidden = await file(tenant, owner, "draft-notes.pdf", "application/pdf");
  ids.guide = await file(tenant, owner, "guide.pdf", "application/pdf");
  ids.foreign = await file(otherTenant, otherOwner, "foreign.pdf", "application/pdf");
  ids.course = await publish(owner, tenant, { kind: "course", slug: "mr-course", title: "Foundations", visibility: "unlisted", lessons: [
    { title: "Welcome", body, published: true, attachmentFileIds: [ids.workbook, ids.photo] },
    { title: "Unpublished", body, published: false, attachmentFileIds: [ids.hidden] },
  ] });
  ids.unbought = await publish(owner, tenant, { kind: "course", slug: "mr-unbought", title: "Not enrolled", visibility: "listed", lessons: [
    { title: "Lesson", body, published: true, attachmentFileIds: [ids.guide] },
  ] });
  ids.product = await publish(owner, tenant, { kind: "download", slug: "mr-guide", title: "Study guide", visibility: "unlisted", fileIds: [ids.guide] });
  ids.otherProduct = await publish(otherOwner, otherTenant, { kind: "download", slug: "mr-foreign", title: "Foreign", visibility: "listed", fileIds: [ids.foreign] });
  await enrolInCatalogItem(f.db, learner, "mr-course");
  await enrolInCatalogItem(f.db, learner, "mr-guide");
  await enrolInCatalogItem(f.db, peer, "mr-foreign");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("lists the caller's course resources on published lessons and owned download files, courses first", async () => {
  const mine = await listMyResources(f.db, learner);
  expect(mine).toEqual([
    { key: `lesson:mr-course:${mine[0].lessonId}:${ids.workbook}`, source: "lesson", slug: "mr-course", itemTitle: "Foundations", lessonId: mine[0].lessonId,
      lessonTitle: "Welcome", fileId: ids.workbook, name: "workbook.pdf", mime: "application/pdf", size: 3072, title: "workbook", ministry: "Resources Ministry", hasCover: false },
    expect.objectContaining({ source: "lesson", fileId: ids.photo, name: "map.png", mime: "image/png" }),
    { key: `product:mr-guide:${ids.guide}`, source: "product", slug: "mr-guide", itemTitle: "Study guide", lessonId: null, lessonTitle: null,
      fileId: ids.guide, name: "guide.pdf", mime: "application/pdf", size: 2048, title: "Study guide", ministry: "Resources Ministry", hasCover: false },
  ]);
  // The unpublished lesson's file and the course they are not enrolled in never appear.
  expect(mine.map((row) => row.fileId)).not.toContain(ids.hidden);
  expect(mine.map((row) => row.slug)).not.toContain("mr-unbought");
});

it("never shows another person's items, and shows nothing to someone with no grants", async () => {
  expect(await keys(peer)).toEqual([`product:mr-foreign:${ids.foreign}`]);
  expect((await keys(learner)).some((key) => key.includes("mr-foreign"))).toBe(false);
  expect(await listMyResources(f.db, outsider)).toEqual([]);
  // The owner of the ministry has no enrolment, so the library stays empty for them too.
  expect(await listMyResources(f.db, owner)).toEqual([]);
});

it("opens one resource only when it is the caller's own", async () => {
  const [workbook] = await listMyResources(f.db, learner);
  expect(await getMyResource(f.db, learner, { slug: "mr-course", fileId: ids.workbook, lessonId: workbook.lessonId })).toMatchObject({ name: "workbook.pdf" });
  expect(await getMyResource(f.db, learner, { slug: "mr-guide", fileId: ids.guide })).toMatchObject({ source: "product", itemTitle: "Study guide" });
  // Another person, an unpurchased course, a file of another item, a draft lesson's file and the wrong lesson all resolve to nothing.
  expect(await getMyResource(f.db, outsider, { slug: "mr-course", fileId: ids.workbook, lessonId: workbook.lessonId })).toBeNull();
  expect(await getMyResource(f.db, learner, { slug: "mr-unbought", fileId: ids.guide, lessonId: workbook.lessonId })).toBeNull();
  expect(await getMyResource(f.db, learner, { slug: "mr-guide", fileId: ids.workbook })).toBeNull();
  expect(await getMyResource(f.db, learner, { slug: "mr-foreign", fileId: ids.foreign })).toBeNull();
  expect(await getMyResource(f.db, learner, { slug: "mr-course", fileId: ids.hidden, lessonId: workbook.lessonId })).toBeNull();
  expect(await getMyResource(f.db, learner, { slug: "mr-course", fileId: ids.workbook, lessonId: randomUUID() })).toBeNull();
});

it("drops an item once the caller's access ends or it is unpublished", async () => {
  await f.admin.query("update entitlements set revoked_at = now() where user_id = $1 and catalog_item_id = $2", [learner, ids.product]);
  expect((await keys(learner)).some((key) => key.startsWith("product:"))).toBe(false);
  const { version } = (await getCatalogDraft(f.db, owner, tenant, ids.course)) as unknown as { version: number };
  await setCatalogState(f.db, owner, tenant, ids.course, { version, state: "draft" });
  expect(await listMyResources(f.db, learner)).toEqual([]);
});
