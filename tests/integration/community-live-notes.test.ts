import { describe, afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase, bothOwners } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { liveNotesEtag, publishLiveNotes, readLiveNotes, saveLiveEvent } from "../../src/server/community-live";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, foreignTenant: string;
const slug = "synthetic-sermon-notes", foreignSlug = "synthetic-foreign-notes";
const [owner, staff, reader, outsider] = ["owner", "staff", "reader", "outsider"].map((user) => `sermon-${user}`);
const content = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe.each(bothOwners)("with %s", (_owner, ownerBypassesRowRules) => {
beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true, ownerBypassesRowRules });
  await fixture.db.insert(users).values([owner, staff, reader, outsider].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(fixture.db, owner, "Synthetic notes ministry")).tenantId;
  foreignTenant = (await createWorkspace(fixture.db, outsider, "Other synthetic notes ministry")).tenantId;
  const { id: community } = await createCommunity(fixture.db, owner, tenant, { name: "Synthetic Notes", slug });
  await createCommunity(fixture.db, outsider, foreignTenant, { name: "Other Notes", slug: foreignSlug });
  await fixture.admin.query("update communities set status='published'");
  await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'member')", [tenant, staff]);
  await fixture.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values ($1,$2,$3,'member','active'),($1,$2,$4,'admin','active')",
    [tenant, community, reader, staff]);
  await fixture.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values ($1,$2,'community',$3,'admin_grant'),($1,$4,'community',$3,'admin_grant')",
    [tenant, reader, community, staff]);
}, 120_000);
afterAll(async () => { await fixture?.close(); });

it("publishes an independent snapshot only after a readable same-ministry document is selected", async () => {
  const { db, admin } = fixture;
  const { rows: [doc] } = await admin.query("insert into docs(tenant_id,title,owner_id) values($1,'Synthetic notes',$2) returning id", [tenant, owner]);
  const { rows: [foreign] } = await admin.query("insert into docs(tenant_id,title,owner_id) values($1,'Other synthetic notes',$2) returning id", [foreignTenant, outsider]);
  const { rows: [page] } = await admin.query(
    "insert into doc_pages(tenant_id,doc_id,title,created_by,content) values($1,$2,'Synthetic page',$3,$4) returning id",
    [tenant, doc.id, owner, JSON.stringify(content("Version one"))]);
  const config = { title: "Synthetic stream", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString(), state: "scheduled", version: 0 };
  await expect(saveLiveEvent(db, owner, slug, null, { ...config, notesDocId: foreign.id })).rejects.toMatchObject({ status: 404 });
  await expect(saveLiveEvent(db, staff, slug, null, { ...config, notesDocId: doc.id })).rejects.toMatchObject({ status: 404 });
  const event = await saveLiveEvent(db, owner, slug, null, { ...config, notesDocId: doc.id });
  await expect(readLiveNotes(db, reader, slug, event.id)).rejects.toMatchObject({ status: 404 });
  await expect(readLiveNotes(db, reader, slug, event.id, true)).rejects.toMatchObject({ status: 404 });
  await expect(publishLiveNotes(db, staff, slug, event.id, { action: "publish" })).rejects.toMatchObject({ status: 404 });
  await expect(publishLiveNotes(db, reader, slug, event.id, { action: "publish" })).rejects.toMatchObject({ status: 404 });
  await publishLiveNotes(db, owner, slug, event.id, { action: "publish" });
  const snapshot = await readLiveNotes(db, reader, slug, event.id);
  expect(snapshot).toMatchObject({ document: { title: "Synthetic notes", pages: [{ id: 1, title: "Synthetic page" }] }, page: { id: 1, content: content("Version one") } });
  expect((snapshot.document as { pages: object[] }).pages[0]).not.toHaveProperty("content");
  expect(JSON.stringify(snapshot)).not.toContain(doc.id);
  await expect(readLiveNotes(db, outsider, foreignSlug, event.id)).rejects.toMatchObject({ status: 404 });
  await expect(readLiveNotes(db, outsider, slug, event.id)).rejects.toMatchObject({ status: 404 });
  await admin.query("update doc_pages set content=$1 where id=$2", [JSON.stringify(content("Version two")), page.id]);
  expect(await readLiveNotes(db, reader, slug, event.id)).toEqual(snapshot);
  await publishLiveNotes(db, owner, slug, event.id, { action: "publish" });
  const republished = await readLiveNotes(db, reader, slug, event.id);
  expect(republished).toMatchObject({ page: { content: content("Version two") } });
  expect(liveNotesEtag(republished)).not.toBe(liveNotesEtag(snapshot));
  await publishLiveNotes(db, owner, slug, event.id, { action: "unpublish" });
  await expect(readLiveNotes(db, reader, slug, event.id)).rejects.toMatchObject({ status: 404 });
});

it("serves a many-page snapshot one page at a time", async () => {
  const { db, admin } = fixture;
  const { rows: [doc] } = await admin.query("insert into docs(tenant_id,title,owner_id) values($1,'Synthetic long notes',$2) returning id", [tenant, owner]);
  const filler = "x".repeat(40_000);
  for (let index = 0; index < 60; index += 1) {
    await admin.query("insert into doc_pages(tenant_id,doc_id,title,position,created_by,content) values($1,$2,$3,$4,$5,$6)",
      [tenant, doc.id, `Synthetic page ${index + 1}`, index, owner, JSON.stringify(content(`${index + 1} ${filler}`))]);
  }
  const config = { title: "Synthetic long stream", videoUrl: "https://youtu.be/Synthetic02", scheduledStart: new Date().toISOString(), state: "scheduled", version: 0 };
  const event = await saveLiveEvent(db, owner, slug, null, { ...config, notesDocId: doc.id });
  await publishLiveNotes(db, owner, slug, event.id, { action: "publish" });
  const first = await readLiveNotes(db, reader, slug, event.id);
  const pages = (first.document as { pages: { id: number; title: string }[] }).pages;
  expect(pages).toHaveLength(60);
  expect(pages.every((page) => !("content" in page))).toBe(true);
  expect(first).toMatchObject({ page: { id: 1, title: "Synthetic page 1" } });
  const later = await readLiveNotes(db, reader, slug, event.id, false, "37");
  expect(later).toMatchObject({ page: { id: 37, title: "Synthetic page 37" } });
  expect(JSON.stringify(later).length).toBeLessThan(60_000);
  expect(liveNotesEtag(later)).not.toBe(liveNotesEtag(first));
  expect(liveNotesEtag(await readLiveNotes(db, reader, slug, event.id, false, "37"))).toBe(liveNotesEtag(later));
  await expect(readLiveNotes(db, reader, slug, event.id, false, "61")).rejects.toMatchObject({ status: 404 });
  expect(() => readLiveNotes(db, reader, slug, event.id, false, "0")).toThrow();
  await expect(admin.query("update community_live_notes set snapshot=jsonb_build_object('pad',repeat(md5(random()::text),5000000)) where event_id=$1", [event.id]))
    .rejects.toMatchObject({ code: "23514" });
});
});
