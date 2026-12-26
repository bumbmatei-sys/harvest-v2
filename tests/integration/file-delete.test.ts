import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createUpload, deleteFile, fileUses, listFiles, publicDownload } from "../../src/server/files/service";
import { changeCampaignLink, listCampaignLinks } from "../../src/server/campaign-links";
import { createCatalogItem, getCatalogDraft, setCatalogState, updateCatalogItem } from "../../src/server/free-catalog";
import { draftPayload, formFromItem } from "../../src/lib/catalog";
import { createCampaign } from "../../src/server/campaigns";
import { createDoc } from "../../src/server/docs";
import { attachFile, listAttachments } from "../../src/server/docs-io";
import { createService, getService as servicePage } from "../../src/server/services";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { createWorkspace } from "../../src/server/workspaces";

// Founder, 26 December 2026: deleting a file takes it away at once, keeps the row for the 30-day clean-up, and never takes away what people already have.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const storage = { presignUpload: async (key: string) => ({ url: key, method: "PUT" as const, headers: {} }), presignDownload: async (key: string) => key } as unknown as StorageAdapter;
const upload = async (user: string, name = "a.txt") => (await createUpload(f.db, storage, user, tenant, { name, mime: "text/plain", size: 100, checksum: "a".repeat(64), visibility: "private" })).file.id;
const ready = (id: string) => f.admin.query("update files set status = 'ready' where id = $1", [id]);
const status = async (id: string) => (await f.admin.query("select status, deleted_at, erased_at, visibility from files where id = $1", [id])).rows[0];

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["fd-owner", "fd-member", "fd-second", "fd-viewer", "fd-out", "fd-buyer"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "fd-owner", "Fixture church", "church")).tenantId;
  other = (await createWorkspace(f.db, "fd-out", "Other church", "church")).tenantId;
  for (const [user, role] of [["fd-member", "member"], ["fd-second", "member"], ["fd-viewer", "viewer"]]) await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, $2, $3)", [tenant, user, role]);
}, 240_000);
afterAll(async () => { await f?.close(); });

it("lets the uploader and a Files manager delete, and nobody else", async () => {
  const mine = await upload("fd-member"), theirs = await upload("fd-member");
  await expect(deleteFile(f.db, "fd-second", tenant, mine)).rejects.toMatchObject({ status: 403 });
  await expect(deleteFile(f.db, "fd-viewer", tenant, mine)).rejects.toMatchObject({ status: 403 });
  await expect(deleteFile(f.db, "fd-out", other, mine)).rejects.toMatchObject({ status: 404 });
  await deleteFile(f.db, "fd-member", tenant, mine);
  await deleteFile(f.db, "fd-owner", tenant, theirs);
  await expect(deleteFile(f.db, "fd-owner", tenant, theirs)).rejects.toMatchObject({ status: 404 });
});

it("takes the file off the list, out of the counts and out of reach, keeps it for the clean-up, and records it", async () => {
  const id = await upload("fd-owner", "photo.txt");
  await ready(id);
  const used = async () => Number((await f.admin.query("select coalesce(sum(size), 0) as used from storage_objects() where tenant_id = $1 and counts", [tenant])).rows[0].used);
  const before = await used();
  await deleteFile(f.db, "fd-owner", tenant, id);
  expect((await listFiles(f.db, "fd-owner", tenant)).map((file) => file.id)).not.toContain(id);
  expect(await used()).toBe(before - 100);
  const row = await status(id);
  expect([row.status, row.visibility, row.deleted_at !== null, row.erased_at]).toEqual(["deleted", "private", true, null]);
  await expect(publicDownload(f.db, storage, tenant, id)).rejects.toMatchObject({ status: 404 });
  // A deleted picture is told apart from an unknown one, so its address can answer with a placeholder.
  const picture = await upload("fd-owner", "p.txt");
  await f.admin.query("update files set mime = 'image/png', status = 'ready' where id = $1", [picture]);
  await f.admin.query("insert into ministry_profiles (tenant_id) values ($1) on conflict do nothing", [tenant]);
  await f.admin.query("insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, 'logo', to_jsonb($2::text), 'public')", [tenant, picture]);
  const gone = async (file: string) => (await f.db.execute(sql`select public.file_is_deleted(${file}::uuid) as gone`)).rows[0]!.gone;
  expect(await gone(picture)).toBe(false);
  await deleteFile(f.db, "fd-owner", tenant, picture);
  expect([await gone(picture), await gone(randomUUID()), await gone(id)]).toEqual([true, false, false]);
  expect((await f.admin.query("select 1 from ministry_profile_fields where tenant_id = $1 and field = 'logo'", [tenant])).rowCount).toBe(0);
  // Nothing brings it back.
  await expect(ready(id)).rejects.toThrow("FILE_DELETED");
  const log = await f.admin.query("select actor_id, metadata from audit_logs where action = 'file.delete' and target_id = $1", [id]);
  expect(log.rows).toEqual([{ actor_id: "fd-owner", metadata: { name: "photo.txt", places: "0" } }]);
});

it("names where a file is used, and refuses while people have a course that uses it", async () => {
  const id = await upload("fd-member", "notes.txt");
  await ready(id);
  await f.admin.query("update files set mime = 'image/png' where id = $1", [id]);
  const item = randomUUID();
  await f.admin.query("insert into catalog_items (tenant_id, id, kind, slug, title, summary, state, visibility, created_by) values ($1, $2, 'course', $3, 'First steps', '', 'draft', 'unlisted', 'fd-owner')", [tenant, item, `first-${item.slice(0, 8)}`]);
  await f.admin.query("update catalog_items set cover_file_id = $3 where tenant_id = $1 and id = $2", [tenant, item, id]);
  // A member who may not open the catalog is still told where their own upload is used.
  expect(await fileUses(f.db, "fd-member", tenant, id)).toEqual({ uses: [{ kind: "course", name: "First steps" }], holders: 0 });
  await f.admin.query("insert into catalog_enrolments (tenant_id, item_id, user_id) values ($1, $2, 'fd-buyer')", [tenant, item]);
  await f.admin.query("insert into entitlements (tenant_id, catalog_item_id, user_id, resource_type, resource_id, source, valid_from, granted_by) values ($1, $2, 'fd-buyer', 'course', $2, 'free_enrolment', now() - interval '1 day', 'fd-owner')", [tenant, item]);
  expect((await fileUses(f.db, "fd-member", tenant, id)).holders).toBe(1);
  await expect(deleteFile(f.db, "fd-owner", tenant, id)).rejects.toMatchObject({ status: 409 });
  expect((await status(id)).status).toBe("ready");
});

it("keeps a line that says the file is deleted on a page, a project and a service part", async () => {
  vi.stubEnv("HARVEST_DOCS", "enabled");
  const { db } = f, owner = "fd-owner", id = await upload(owner, "plan.txt");
  await ready(id);
  const doc = await createDoc(db, owner, tenant, { title: "Plan" });
  await attachFile(db, owner, tenant, doc.id, { fileId: id });
  const campaign = (await createCampaign(db, owner, tenant, { name: "Outreach", type: "conference" }, randomUUID())).id;
  await changeCampaignLink(db, owner, tenant, campaign, { kind: "file", targetId: id, linked: true });
  const service = (await createService(db, owner, tenant, { title: "Sunday", startsAt: "2027-01-03T09:00:00Z" })).id;
  await f.admin.query("insert into service_parts (tenant_id, id, service_id, position, kind, title, minutes, file_id) values ($1, gen_random_uuid(), $2, 0, 'song', 'Opening', 5, $3)", [tenant, service, id]);
  await deleteFile(db, owner, tenant, id);
  expect(await listAttachments(db, owner, tenant, doc.id)).toMatchObject([{ fileId: id, name: "", deleted: true }]);
  expect((await listCampaignLinks(db, owner, tenant, campaign)).links).toMatchObject([{ targetId: id, label: "", deleted: true }]);
  expect((await servicePage(db, owner, tenant, service)).files).toEqual([{ id, name: "", deleted: true }]);
  // A copy of the service does not carry the deleted file, and the line can be taken off the project but not put back.
  const copy = (await createService(db, owner, tenant, { title: "Next", startsAt: "2027-01-10T09:00:00Z", from: { serviceId: service } })).id;
  expect((await servicePage(db, owner, tenant, copy)).files).toEqual([]);
  await changeCampaignLink(db, owner, tenant, campaign, { kind: "file", targetId: id, linked: false });
  await expect(changeCampaignLink(db, owner, tenant, campaign, { kind: "file", targetId: id, linked: true })).rejects.toMatchObject({ status: 404 });
  vi.unstubAllEnvs();
});

it("takes a deleted file out of a lesson and a product, so both can still be saved", async () => {
  const { db } = f, owner = "fd-owner";
  const make = async (name: string, mime: string) => { const id = await upload(owner, `${name}.txt`); await f.admin.query("update files set status = 'ready', mime = $2 where id = $1", [id, mime]); return id; };
  for (const state of ["draft", "published"] as const) {
    const cover = await make(`cover-${state}.png`, "image/png"), sheet = await make(`sheet-${state}.pdf`, "application/pdf");
    const course = await createCatalogItem(db, owner, tenant, { kind: "course", title: `Course ${state}`, slug: `course-${state}`, summary: "", visibility: "unlisted", coverFileId: cover,
      lessons: [{ title: "One", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] }, attachmentFileIds: [sheet] }] });
    let draft = await getCatalogDraft(db, owner, tenant, course.id);
    if (state === "published") {
      await setCatalogState(db, owner, tenant, course.id, { version: draft.version, state: "published" });
      draft = await getCatalogDraft(db, owner, tenant, course.id);
    }
    await deleteFile(db, owner, tenant, sheet);
    await deleteFile(db, owner, tenant, cover);
    const after = await getCatalogDraft(db, owner, tenant, course.id);
    expect([after.coverFileId, (after as { lessons: { attachmentFileIds?: string[] }[] }).lessons[0].attachmentFileIds, after.version > draft.version]).toEqual([null, [], true]);
    await updateCatalogItem(db, owner, tenant, course.id, { version: after.version, live: state === "published", draft: draftPayload("course", formFromItem(after)) });
  }
  const download = await make("book.pdf", "application/pdf");
  const product = await createCatalogItem(db, owner, tenant, { kind: "download", title: "A book", slug: "a-book", summary: "", visibility: "unlisted", fileIds: [download] });
  await deleteFile(db, owner, tenant, download);
  const left = await getCatalogDraft(db, owner, tenant, product.id);
  expect((left as { fileIds: string[] }).fileIds).toEqual([]);
  await updateCatalogItem(db, owner, tenant, product.id, { version: left.version, draft: draftPayload("download", formFromItem(left)) });
});

it("names an automatic reply that sends the file, and never a private document's title to someone else", async () => {
  vi.stubEnv("HARVEST_DOCS", "enabled");
  const { db } = f, id = await upload("fd-member", "private.txt");
  await ready(id);
  const doc = await createDoc(db, "fd-owner", tenant, { title: "Secret plans" });
  await attachFile(db, "fd-owner", tenant, doc.id, { fileId: id });
  expect((await fileUses(db, "fd-member", tenant, id)).uses).toEqual([{ kind: "private_doc", name: "" }]);
  expect((await fileUses(db, "fd-owner", tenant, id)).uses).toEqual([{ kind: "doc", name: "Secret plans" }]);
  vi.unstubAllEnvs();
});

it("names the document a page cover is in, without its title for someone else's private document", async () => {
  const { db } = f, id = await upload("fd-member", "cover.txt");
  await ready(id);
  const doc = await createDoc(db, "fd-owner", tenant, { title: "Retreat notes" });
  await f.admin.query("update doc_pages set style = jsonb_build_object('coverFileId', $2::text) where doc_id = $1", [doc.id, id]);
  expect((await fileUses(db, "fd-owner", tenant, id)).uses).toEqual([{ kind: "doc", name: "Retreat notes" }]);
  expect((await fileUses(db, "fd-member", tenant, id)).uses).toEqual([{ kind: "private_doc", name: "" }]);
});
