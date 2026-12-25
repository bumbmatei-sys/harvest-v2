import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { catalogEnrolments, catalogFiles, catalogLessons, communityProductLinks, entitlements, files, users } from "../../src/db/schema";
import { communityAccess, createCommunity } from "../../src/server/communities";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { withTenant } from "../../src/server/tenancy";
import {
  catalogDownload, openCatalogDownload, createCatalogItem, enrolInCatalogItem, getCatalogContent, getCatalogDraft, listCatalog,
  getPublicCatalogItem, setCatalogState, setCommunityProductLink, updateCatalogItem,
} from "../../src/server/free-catalog";

const people = ["catalog-owner", "catalog-admin", "catalog-viewer", "catalog-member", "catalog-other", "catalog-learner"];
const [owner, admin, viewer, member, other, learner] = people;
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, foreignTenant: string, circle: string, foreignCircle: string;
const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Private lesson" }] }] };
const course = (slug: string) => ({ kind: "course", slug, title: "Free course", visibility: "unlisted",
  lessons: [{ title: "Published lesson", body, published: true }, { title: "Draft lesson", body, published: false }] });
const notFound = { status: 404 };
const legacyTenant = randomUUID(), legacyCircle = randomUUID();

beforeAll(async () => {
  f = await testDatabase({
    migrationOwner: true,
    async beforeChatMigration(db) {
      await db.query("insert into users (id,name,email) values ('legacy-owner','Owner','legacy-owner@example.test'), ('legacy-member','Member','legacy-member@example.test')");
      await db.query("insert into workspaces (tenant_id,name,created_by) values ($1,'Legacy ministry','legacy-owner')", [legacyTenant]);
      await db.query("insert into communities (tenant_id,id,slug,name) values ($1,$2,'legacy-circle','Legacy circle')", [legacyTenant, legacyCircle]);
      await db.query("insert into community_memberships (tenant_id,community_id,user_id,status) values ($1,$2,'legacy-member','active')", [legacyTenant, legacyCircle]);
      await db.query("insert into entitlements (tenant_id,resource_type,resource_id,user_id,source) values ($1,'community',$2,'legacy-member','admin_grant')", [legacyTenant, legacyCircle]);
    },
  });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: id+"@example.test", emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Catalog Ministry", "church")).tenantId;
  foreignTenant = (await createWorkspace(f.db, other, "Other Ministry", "church")).tenantId;
  await putMember(f.db, owner, tenant, admin+"@example.test", "admin");
  await putMember(f.db, owner, tenant, viewer+"@example.test", "viewer");
  await putMember(f.db, owner, tenant, member+"@example.test", "member");
  circle = (await createCommunity(f.db, owner, tenant, { name: "Course community", slug: "course-community" })).id;
  foreignCircle = (await createCommunity(f.db, other, foreignTenant, { name: "Foreign community", slug: "foreign-community" })).id;
});
afterAll(async () => { await f?.close(); });

it("separates metadata, authoring, anonymous publication and the enrolment grant", async () => {
  const input = course("bible-study");
  const draft = await createCatalogItem(f.db, admin, tenant, input);
  expect(await getCatalogDraft(f.db, owner, tenant, draft.id)).toMatchObject({ state: "draft", lessons: [{ body }, { body }] });
  for (const user of [viewer, member]) {
    await expect(getCatalogDraft(f.db, user, tenant, draft.id)).rejects.toMatchObject(notFound);
    await expect(updateCatalogItem(f.db, user, tenant, draft.id, { draft: input, version: 1 })).rejects.toMatchObject(notFound);
    await expect(withTenant(f.db, user, tenant, "workspace:read", (tx) => tx.select().from(catalogLessons))).resolves.toEqual([]);
  }
  await expect(getCatalogDraft(f.db, other, foreignTenant, draft.id)).rejects.toMatchObject(notFound);
  await expect(getPublicCatalogItem(f.db, input.slug)).rejects.toMatchObject(notFound);
  await expect(enrolInCatalogItem(f.db, learner, input.slug)).rejects.toMatchObject(notFound);
  await expect(setCatalogState(f.db, owner, tenant, draft.id, { version: 1, state: "published" })).resolves.toMatchObject({ version: 2 });
  await expect(getPublicCatalogItem(f.db, input.slug)).resolves.toEqual({ slug: input.slug, title: input.title, summary: "", kind: "course", priceLabel: "Free", paid: false, price: null, hasCover: false, author: null });
  await expect(getCatalogContent(f.db, learner, input.slug)).rejects.toMatchObject(notFound);
  await expect(Promise.all([enrolInCatalogItem(f.db, learner, input.slug), enrolInCatalogItem(f.db, learner, input.slug)]))
    .resolves.toEqual([{ enrolled: true }, { enrolled: true }]);
  await expect(getCatalogContent(f.db, learner, input.slug)).resolves.toMatchObject({ lessons: [{ title: "Published lesson", body }], files: [] });
  for (const user of [viewer, member]) {
    await expect(getCatalogContent(f.db, user, input.slug)).rejects.toMatchObject(notFound);
    await expect(withTenant(f.db, user, tenant, "workspace:read", (tx) =>
      tx.select().from(entitlements).where(eq(entitlements.resourceId, draft.id)))).resolves.toEqual([]);
    await expect(withTenant(f.db, user, tenant, "workspace:read", (tx) => tx.select().from(catalogEnrolments))).rejects.toThrow();
  }
  expect((await f.admin.query("select count(*)::int n from catalog_enrolments where item_id=$1", [draft.id])).rows).toEqual([{ n: 1 }]);
  expect((await f.admin.query("select count(*)::int n from entitlements where catalog_item_id=$1", [draft.id])).rows).toEqual([{ n: 1 }]);
  expect((await f.admin.query("select count(*)::int n from workspace_members where user_id=$1", [learner])).rows).toEqual([{ n: 0 }]);
  expect((await f.admin.query("select metadata from audit_logs where target_id=$1 and action='catalog.enrol'", [draft.id])).rows).toEqual([{ metadata: {} }]);
  await setCatalogState(f.db, owner, tenant, draft.id, { version: 2, state: "archived" });
  await expect(getCatalogContent(f.db, learner, input.slug)).rejects.toMatchObject(notFound);
  await expect(getPublicCatalogItem(f.db, input.slug)).rejects.toMatchObject(notFound);
});

it("closes the lessons when the learner's access has ended, and keeps the course itself", async () => {
  const input = course("ended-access");
  const item = await createCatalogItem(f.db, admin, tenant, input);
  await setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" });
  await enrolInCatalogItem(f.db, learner, input.slug);
  await expect(getCatalogContent(f.db, learner, input.slug)).resolves.toMatchObject({ lessons: [{ title: "Published lesson" }] });
  // Access that has run out (an end date in the past): the same answer as never having had it.
  await f.admin.query("update entitlements set valid_from = now() - interval '2 days', valid_until = now() - interval '1 day' where catalog_item_id = $1", [item.id]);
  await expect(getCatalogContent(f.db, learner, input.slug)).rejects.toMatchObject(notFound);
  await expect(getPublicCatalogItem(f.db, input.slug)).resolves.toMatchObject({ title: input.title });
});

it("keeps draft metadata from members and viewers in lists, direct lookups and SQL", async () => {
  const privateDraft = { ...course("editor-only"), title: "Unpublished title", summary: "Unpublished summary" };
  const item = await createCatalogItem(f.db, admin, tenant, privateDraft);
  const published = await createCatalogItem(f.db, owner, tenant, course("visible-catalog-item"));
  await setCatalogState(f.db, owner, tenant, published.id, { version: 1, state: "published" });
  for (const user of [owner, admin]) {
    await expect(listCatalog(f.db, user, tenant, null)).resolves.toContainEqual(expect.objectContaining({
      id: item.id, title: privateDraft.title, summary: privateDraft.summary, slug: privateDraft.slug,
    }));
  }
  // Narrowed to one kind, the page holds only that kind.
  for (const kind of ["course", "download"]) {
    const narrowed = await listCatalog(f.db, owner, tenant, null, kind);
    expect(narrowed.every((entry) => entry.kind === kind)).toBe(true);
  }
  const kind = (await listCatalog(f.db, owner, tenant, null)).find((entry) => entry.id === item.id)!.kind;
  expect((await listCatalog(f.db, owner, tenant, null, kind)).map((entry) => entry.id)).toContain(item.id);
  const edited = (await listCatalog(f.db, owner, tenant, null, null, "recent")).map((entry) => entry.updatedAt.getTime());
  expect(edited).toEqual([...edited].sort((a, b) => b - a));
  for (const user of [viewer, member]) {
    const items = await listCatalog(f.db, user, tenant, null);
    expect(items.some(entry => entry.id === item.id)).toBe(false);
    expect(items).toContainEqual(expect.objectContaining({ id: published.id, state: "published" }));
    await expect(getCatalogDraft(f.db, user, tenant, item.id)).rejects.toMatchObject(notFound);
    await expect(getCatalogDraft(f.db, user, tenant, published.id)).resolves.not.toHaveProperty("lessons");
    await expect(withTenant(f.db, user, tenant, "workspace:read", tx => tx.execute(sql`
      select title, summary, slug from catalog_items where id = ${item.id}::uuid
    `))).resolves.toMatchObject({ rows: [] });
  }
});

it("returns the same validation error for local and foreign draft addresses on create and edit", async () => {
  const local = course("local-draft-address"), remote = course("foreign-draft-address");
  await createCatalogItem(f.db, admin, tenant, local);
  await createCatalogItem(f.db, other, foreignTenant, remote);
  const editable = await createCatalogItem(f.db, owner, tenant, course("unique-editable-address"));
  const validation = { status: 400, message: "Check the supplied details.", details: { reason: "address_unavailable" } };
  for (const item of [local, remote]) {
    await expect(createCatalogItem(f.db, owner, tenant, item)).rejects.toMatchObject(validation);
    await expect(updateCatalogItem(f.db, owner, tenant, editable.id, { version: 1, draft: item })).rejects.toMatchObject(validation);
  }
  await expect(updateCatalogItem(f.db, owner, tenant, editable.id, { version: 2, draft: remote }))
    .rejects.toMatchObject({ status: 409, message: "This record changed since you opened it. Reload to see the latest version, then try again." });
  await expect(getCatalogDraft(f.db, owner, tenant, editable.id)).resolves.toMatchObject({ version: 1, slug: "unique-editable-address" });
});

it("links the canonical published item to a same-ministry community without granting access", async () => {
  const input = course("linked-course");
  const item = await createCatalogItem(f.db, owner, tenant, input);
  await expect(setCommunityProductLink(f.db, owner, tenant, circle, item.id, { position: 3 })).rejects.toMatchObject(notFound);
  await setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" });
  await expect(setCommunityProductLink(f.db, owner, tenant, foreignCircle, item.id, { position: 3 })).rejects.toMatchObject(notFound);
  await expect(setCommunityProductLink(f.db, owner, tenant, circle, item.id, { position: 3 })).resolves.toEqual({ linked: true });
  // Authors see which communities show the item; members and viewers do not, and the link still confers no access.
  await expect(getCatalogDraft(f.db, admin, tenant, item.id)).resolves.toMatchObject({ communityIds: [circle] });
  for (const user of [viewer, member]) await expect(getCatalogDraft(f.db, user, tenant, item.id)).resolves.not.toHaveProperty("communityIds");
  await expect(getCatalogContent(f.db, owner, input.slug)).rejects.toMatchObject(notFound);
  await expect(withTenant(f.db, viewer, tenant, "workspace:read", (tx) => tx.select().from(communityProductLinks))).resolves.toEqual([]);
  await expect(f.admin.query("insert into community_product_links(tenant_id,community_id,item_id,kind) values($1,$2,$3,'course')",
    [tenant, foreignCircle, item.id])).rejects.toMatchObject({ code: "23503" });
  await expect(setCommunityProductLink(f.db, owner, tenant, circle, item.id, undefined, true)).resolves.toEqual({ linked: false });
  await expect(getCatalogDraft(f.db, owner, tenant, item.id)).resolves.toMatchObject({ communityIds: [] });
});

it("checks ready private files at publication and at every same-origin file request", async () => {
  const fileId = randomUUID(), foreignFile = randomUUID();
  await f.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum)
    values ($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'lesson.pdf','application/pdf',8,repeat('a',64)),
           ($4,$5,$6,'workspaces/'||$5::uuid::text||'/files/'||$4::uuid::text,'other.pdf','application/pdf',8,repeat('b',64))`,
    [fileId, tenant, owner, foreignFile, foreignTenant, other]);
  const draft = { kind: "download", title: "Activity sheet", visibility: "listed", slug: "activity-sheet", fileIds: [fileId] };
  await expect(createCatalogItem(f.db, owner, tenant, { ...draft, fileIds: [foreignFile] })).rejects.toMatchObject(notFound);
  const item = await createCatalogItem(f.db, owner, tenant, draft);
  await expect(setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" })).rejects.toMatchObject({ status: 400 });
  await f.admin.query("update files set status='ready' where id=$1", [fileId]);
  await setCatalogState(f.db, owner, tenant, item.id, { version: 1, state: "published" });
  const open = vi.fn(async () => new Response("%PDF-1.7").body);
  await expect(openCatalogDownload(f.db, learner, draft.slug, fileId, open)).rejects.toMatchObject(notFound);
  expect(open).not.toHaveBeenCalled();
  await enrolInCatalogItem(f.db, learner, draft.slug);
  await expect(openCatalogDownload(f.db, learner, draft.slug, foreignFile, open)).rejects.toMatchObject(notFound);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.invalid");
  try {
    await expect(catalogDownload(f.db, learner, draft.slug, fileId)).resolves.toEqual({
      url: `https://app.example.invalid/api/catalog/${draft.slug}/files/${fileId}/inline`,
    });
  } finally { vi.unstubAllEnvs(); }
  const response = await openCatalogDownload(f.db, learner, draft.slug, fileId, open);
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(response.headers.get("content-disposition")).toBe("inline");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-length")).toBe("8");
  expect(await response.text()).toBe("%PDF-1.7");
  await expect(getCatalogContent(f.db, learner, draft.slug)).resolves.toMatchObject({ files: [{ id: fileId }] });
  await f.admin.query("update files set social_upload=true, media_metadata='{}' where id=$1", [fileId]);
  await expect(getCatalogContent(f.db, learner, draft.slug)).resolves.toMatchObject({ files: [] });
  await expect(openCatalogDownload(f.db, learner, draft.slug, fileId, open)).rejects.toMatchObject(notFound);
  await f.admin.query("update files set social_upload=false, media_metadata=null where id=$1", [fileId]);
  await f.admin.query("update entitlements set revoked_at=now() where catalog_item_id=$1 and user_id=$2", [item.id, learner]);
  await expect(openCatalogDownload(f.db, learner, draft.slug, fileId, open)).rejects.toMatchObject(notFound);
  await expect(catalogDownload(f.db, learner, draft.slug, fileId)).rejects.toMatchObject(notFound);
  await expect(withTenant(f.db, member, tenant, "workspace:read", (tx) => tx.select().from(catalogFiles))).resolves.toEqual([]);
  expect(open).toHaveBeenCalledExactlyOnceWith(`workspaces/${tenant}/files/${fileId}`);
  expect((await f.admin.query("select visibility from files where id=$1", [fileId])).rows[0].visibility).toBe("private");
  await expect(withTenant(f.db, owner, tenant, "workspace:read", (tx) => tx.select({ id: files.id }).from(files))).resolves.toContainEqual({ id: fileId });
});

it("forces RLS on every new table and denies raw cross-tenant operations", async () => {
  expect((await f.admin.query(`select relname from pg_class where relrowsecurity and relforcerowsecurity and
    (relname like 'catalog_%' or relname='community_product_links') order by relname`)).rows.map((row) => row.relname))
    .toEqual(["catalog_asset_grants", "catalog_enrolments", "catalog_files", "catalog_items", "catalog_landings", "catalog_lesson_attachments", "catalog_lessons", "catalog_levels", "catalog_notes", "catalog_progress", "catalog_reviews", "catalog_sections", "community_product_links"]);
  expect((await f.admin.query(`select roles::text[] as roles from pg_policies
    where schemaname='public' and tablename='files' and policyname='catalog_resolver_file'`)).rows)
    .toEqual([{ roles: [f.migrationOwner] }]);
  const input = course("safe-content");
  const item = await createCatalogItem(f.db, owner, tenant, input);
  await expect(withTenant(f.db, other, foreignTenant, "workspace:read", (tx) =>
    tx.execute(sql`select * from catalog_items where id=${item.id}`))).resolves.toMatchObject({ rows: [] });
  await expect(updateCatalogItem(f.db, owner, tenant, item.id, { version: 2, draft: input })).rejects.toMatchObject({ status: 409 });
  await expect(updateCatalogItem(f.db, owner, tenant, item.id, { version: 1, draft: { ...input, lessons: [
    { title: "Script", published: true, body: { type: "doc", content: [{ type: "iframe" }] } },
  ] } })).rejects.toMatchObject({ name: "ZodError" });
});

it("preserves existing community grants when upgrading to the course and product grant model", async () => {
  expect(await communityAccess(f.db, "legacy-member", legacyCircle)).toEqual({
    allowed: true, role: "member", sources: ["admin_grant"],
  });
  expect((await f.admin.query("select catalog_item_id from entitlements where tenant_id=$1", [legacyTenant])).rows)
    .toEqual([{ catalog_item_id: null }]);
});

it("saves changes to a published course only as a deliberate live save, keeping its address and a published lesson", async () => {
  const input = course("live-save");
  const made = await createCatalogItem(f.db, owner, tenant, input);
  await setCatalogState(f.db, owner, tenant, made.id, { version: made.version, state: "published" });
  const read = await getCatalogDraft(f.db, owner, tenant, made.id) as { version: number; visibility: string; lessons: { id: string }[] };
  const lessons = input.lessons.map((lesson, at) => ({ ...lesson, id: read.lessons[at].id }));
  const draft = { ...input, lessons: [{ ...lessons[0], title: "Renamed" }, lessons[1]] };
  await expect(updateCatalogItem(f.db, owner, tenant, made.id, { draft, version: read.version })).rejects.toMatchObject({ status: 409 });
  await expect(updateCatalogItem(f.db, member, tenant, made.id, { draft, version: read.version, live: true })).rejects.toMatchObject(notFound);
  await expect(updateCatalogItem(f.db, owner, tenant, made.id, { draft: { ...draft, slug: "another" }, version: read.version, live: true })).rejects.toMatchObject({ status: 400 });
  await expect(updateCatalogItem(f.db, owner, tenant, made.id, { draft: { ...draft, lessons: draft.lessons.map((lesson) => ({ ...lesson, published: false })) }, version: read.version, live: true })).rejects.toMatchObject({ status: 400 });
  await updateCatalogItem(f.db, owner, tenant, made.id, { draft, version: read.version, live: true });
  expect(await getCatalogDraft(f.db, owner, tenant, made.id)).toMatchObject({ state: "published", visibility: read.visibility, lessons: [{ title: "Renamed" }, { title: "Draft lesson" }] });
});

it("keeps https, http and mail links in a lesson and refuses any other instead of dropping it", async () => {
  const link = (href: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read", marks: [{ type: "link", attrs: { href } }] }] }] });
  const input = course("lesson-links"), one = (href: string) => ({ ...input, lessons: [{ title: "Links", body: link(href), published: true }] });
  for (const href of ["javascript:alert(1)", "tel:123", "ftp://example.test/a"]) await expect(createCatalogItem(f.db, owner, tenant, one(href))).rejects.toThrow("Invalid lesson body");
  for (const [at, href] of ["https://example.test/a", "http://example.test/a", "mailto:team@example.test"].entries()) {
    const made = await createCatalogItem(f.db, owner, tenant, { ...one(href), slug: `lesson-links-${at}` });
    expect(await getCatalogDraft(f.db, owner, tenant, made.id)).toMatchObject({ lessons: [{ body: link(href) }] });
  }
});
