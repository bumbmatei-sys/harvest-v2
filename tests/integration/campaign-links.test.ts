import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { changeMemberAccess } from "../../src/server/access";
import { eraseContact } from "../../src/server/contacts";
import { mergeContacts } from "../../src/server/crm-merge";
import { withUser } from "../../src/server/tenancy";
import { campaignLinkCandidates, changeCampaignLink, listCampaignLinks, listEventProjects, eventProjectCandidates, listRecordProjects, recordProjectCandidates } from "../../src/server/campaign-links";
import { setCampaignEvent } from "../../src/server/campaign-events";
import { withTenant } from "../../src/server/tenancy";

// Project links (U02-04): a campaign points at existing records; unlinking removes only the link, and a link never shows a record its module would hide.
const people = ["cl-owner", "cl-admin", "cl-member", "cl-viewer", "cl-campaigns", "cl-other"];
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, other: string, campaign: string, foreignCampaign: string;
let contact: string, form: string, sharedDoc: string, privateDoc: string, file: string, course: string, draftCourse: string, article: string, foreignContact: string;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number }) => error.status ?? 500);
const one = async (query: string, values: unknown[]) => (await f.admin.query(query, values)).rows[0].id as string;
const link = (user: string, kind: string, targetId: string, linked = true, id = campaign) => changeCampaignLink(f.db, user, tenant, id, { kind, targetId, linked });
const seen = async (user: string) => (await listCampaignLinks(f.db, user, tenant, campaign)).links.map((row) => `${row.kind}:${row.label}`).sort();
const offered = async (user: string, kind: string) => (await campaignLinkCandidates(f.db, user, tenant, campaign, { kind, q: "" })).map((row) => row.label).sort();

beforeAll(async () => {
  vi.stubEnv("HARVEST_ENV", "test");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "cl-owner", "Linking ministry", "church")).tenantId;
  other = (await createWorkspace(f.db, "cl-other", "Other ministry", "church")).tenantId;
  for (const [id, role] of [["cl-admin", "admin"], ["cl-member", "member"], ["cl-viewer", "viewer"], ["cl-campaigns", "viewer"]] as const)
    await putMember(f.db, "cl-owner", tenant, `${id}@example.test`, role);
  await changeMemberAccess(f.db, "cl-owner", tenant, { userId: "cl-campaigns", role: "collaborator", grants: { campaigns: "manage" } });
  const campaignRow = (ministry: string, owner: string) => one("insert into campaigns (tenant_id, owner_user_id, type, name, idempotency_key, fingerprint) values ($1,$2,'conference','Linked project',$3,repeat('a',64)) returning id", [ministry, owner, randomUUID()]);
  campaign = await campaignRow(tenant, "cl-owner"); foreignCampaign = await campaignRow(other, "cl-other");
  contact = await one("insert into contacts (tenant_id, name) values ($1,'Synthetic speaker') returning id", [tenant]);
  foreignContact = await one("insert into contacts (tenant_id, name) values ($1,'Foreign person') returning id", [other]);
  form = await one("insert into forms (tenant_id, name, created_by) values ($1,'Volunteer sign-up','cl-owner') returning id", [tenant]);
  sharedDoc = await one("insert into docs (tenant_id, title, owner_id, visibility) values ($1,'Run sheet','cl-owner','ministry') returning id", [tenant]);
  privateDoc = await one("insert into docs (tenant_id, title, owner_id) values ($1,'Private notes','cl-owner') returning id", [tenant]);
  const fileId = randomUUID();
  file = await one("insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status) values ($1,$2,'cl-owner',$3,'Floor plan.pdf','application/pdf',10,repeat('a',64),'ready') returning id", [fileId, tenant, `workspaces/${tenant}/files/${fileId}`]);
  const item = (title: string, state: string) => one("insert into catalog_items (tenant_id, kind, slug, title, state) values ($1,'course',$2,$3,$4) returning id", [tenant, `c-${randomUUID().slice(0, 8)}`, title, state]);
  course = await item("Foundations", "published"); draftCourse = await item("Unfinished course", "draft");
  await f.admin.query("insert into blog_settings (tenant_id, handle, title, created_by) values ($1,'linking-news','News','cl-owner')", [tenant]);
  article = await one("insert into blog_posts (tenant_id, slug, title, body, created_by) values ($1,'news','Conference news','{}','cl-owner') returning id", [tenant]);
}, 120000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("links each kind once, keeps the record when unlinked and audits real changes only", async () => {
  for (const [kind, id] of [["person", contact], ["form", form], ["doc", sharedDoc], ["file", file], ["course", course], ["article", article]] as const) {
    await link("cl-owner", kind, id);
    await link("cl-owner", kind, id);
  }
  expect(await seen("cl-owner")).toEqual(["article:Conference news", "course:Foundations", "doc:Run sheet", "file:Floor plan.pdf", "form:Volunteer sign-up", "person:Synthetic speaker"]);
  expect((await f.admin.query("select count(*)::int as n from campaign_links where campaign_id=$1", [campaign])).rows[0].n).toBe(6);
  await link("cl-admin", "form", form, false);
  await link("cl-admin", "form", form, false);
  expect((await f.admin.query("select count(*)::int as n from forms where id=$1 and archived_at is null", [form])).rows[0].n).toBe(1);
  const audit = (await f.admin.query("select action from audit_logs where tenant_id=$1 and action like 'campaign.link.%'", [tenant])).rows.map((row) => row.action);
  expect(audit.filter((action) => action === "campaign.link.add")).toHaveLength(6);
  expect(audit.filter((action) => action === "campaign.link.remove")).toHaveLength(1);
  await link("cl-owner", "form", form);
});

it("never shows or offers a record its own module would hide", async () => {
  await link("cl-owner", "doc", privateDoc);
  await link("cl-owner", "course", draftCourse);
  // A member reads people, ministry docs, files and published courses; not forms, articles, another person's private doc or a draft course.
  expect(await seen("cl-member")).toEqual(["course:Foundations", "doc:Run sheet", "file:Floor plan.pdf", "person:Synthetic speaker"]);
  // A collaborator with campaigns only: campaigns are theirs, other modules are not.
  expect((await seen("cl-campaigns")).filter((row) => /^(person|file|form|article):/.test(row))).toEqual([]);
  for (const kind of ["form", "article"]) expect(await status(campaignLinkCandidates(f.db, "cl-member", tenant, campaign, { kind, q: "" }))).toBe(403);
  expect(await status(link("cl-member", "form", form))).toBe(403);
  expect(await status(link("cl-member", "doc", privateDoc))).toBe(404);
  expect(await status(link("cl-campaigns", "person", contact))).toBe(403);
  expect(await offered("cl-owner", "person")).toEqual([]); // already linked
  await link("cl-owner", "person", contact, false);
  expect(await offered("cl-member", "person")).toEqual(["Synthetic speaker"]);
});

it("refuses viewers, other ministries' records and other ministries' projects", async () => {
  expect(await status(link("cl-viewer", "doc", sharedDoc, false))).toBe(403);
  expect(await seen("cl-viewer")).toContain("doc:Run sheet");
  expect(await status(link("cl-owner", "person", foreignContact))).toBe(404);
  expect(await status(link("cl-owner", "person", contact, true, foreignCampaign))).toBe(404);
  expect(await status(listCampaignLinks(f.db, "cl-other", tenant, campaign))).toBe(403);
  const direct = await withUser(f.db, "cl-other", async (tx) => { await tx.execute(sql`select set_config('app.tenant_id', ${tenant}, true)`); return tx.execute(sql`select * from campaign_links`); });
  expect(direct.rows).toEqual([]);
});

it("drops a link to a deleted doc or erased person from the list", async () => {
  await link("cl-owner", "person", contact);
  await f.admin.query("update docs set deleted_at=now() where id=$1", [sharedDoc]);
  await eraseContact(f.db, "cl-owner", tenant, contact);
  expect((await seen("cl-owner")).filter((row) => /^(person:Synthetic|doc:Run)/.test(row))).toEqual([]);
});

it("moves a person's link to the survivor when two records are merged", async () => {
  const add = async (name: string) => (await f.admin.query("insert into contacts (tenant_id, name) values ($1,$2) returning id, version", [tenant, name])).rows[0] as { id: string; version: number };
  const source = await add("Synthetic duplicate"), target = await add("Synthetic survivor");
  await link("cl-owner", "person", source.id);
  await mergeContacts(f.db, "cl-owner", tenant, target.id, { sourceId: source.id, sourceVersion: source.version, targetVersion: target.version });
  expect(await seen("cl-owner")).toContain("person:Synthetic survivor");
  const moved = (await f.admin.query("select contact_id from campaign_links where campaign_id=$1 and contact_id in ($2,$3)", [campaign, source.id, target.id])).rows;
  expect(moved).toEqual([{ contact_id: target.id }]);
  // Both already linked: the survivor's link takes over the merged one's partner mark.
  const partner = await add("Synthetic partner duplicate"), kept = await add("Synthetic partner survivor");
  await link("cl-owner", "person", kept.id);
  await changeCampaignLink(f.db, "cl-owner", tenant, campaign, { kind: "person", targetId: partner.id, linked: true, partner: true });
  await mergeContacts(f.db, "cl-owner", tenant, kept.id, { sourceId: partner.id, sourceVersion: partner.version, targetVersion: kept.version });
  expect((await f.admin.query("select contact_id, partner from campaign_links where campaign_id=$1 and contact_id in ($2,$3)", [campaign, partner.id, kept.id])).rows).toEqual([{ contact_id: kept.id, partner: true }]);
});

it("reads the links from the person's side, and offers adding only to who may link", async () => {
  const person = (await f.admin.query("insert into contacts (tenant_id, name) values ($1,'Linked from here') returning id", [tenant])).rows[0].id as string;
  expect((await listRecordProjects(f.db, "cl-owner", tenant, "person", person)).projects).toEqual([]);
  expect((await recordProjectCandidates(f.db, "cl-member", tenant, "person", person, "linked")).map((row) => row.label)).toEqual(["Linked project"]);
  await link("cl-member", "person", person);
  expect((await listRecordProjects(f.db, "cl-owner", tenant, "person", person)).projects.map((row) => row.label)).toEqual(["Linked project"]);
  expect(await recordProjectCandidates(f.db, "cl-member", tenant, "person", person, "")).toEqual([]);
  expect((await listRecordProjects(f.db, "cl-viewer", tenant, "person", person).catch(() => ({ manage: false }))).manage).toBe(false);
  // A Projects-only collaborator: no kind to add on a project, and nothing of a person.
  expect((await listCampaignLinks(f.db, "cl-campaigns", tenant, campaign)).kinds).toEqual([]);
  expect(await status(listRecordProjects(f.db, "cl-campaigns", tenant, "person", person))).toBe(403);
  expect(await status(listRecordProjects(f.db, "cl-owner", tenant, "person", foreignContact))).toBe(404);
  // The same from a form: listed once linked, refused to who may not read forms.
  await link("cl-owner", "form", form);
  expect((await listRecordProjects(f.db, "cl-owner", tenant, "form", form)).projects.map((row) => row.label)).toContain("Linked project");
  expect(await status(listRecordProjects(f.db, "cl-viewer", tenant, "form", form))).toBe(403);
});

it("shows the projects of an event only to who may read both projects and the event", async () => {
  const event = (await f.admin.query("insert into events (tenant_id, id, title, time_zone, starts_at, ends_at) values ($1, gen_random_uuid(), 'Linked event', 'UTC', now(), now() + interval '1 hour') returning id", [tenant])).rows[0].id as string;
  await setCampaignEvent(f.db, "cl-owner", tenant, campaign, { eventId: event, linked: true });
  expect((await listEventProjects(f.db, "cl-owner", tenant, event)).projects.map((row) => row.label)).toEqual(["Linked project"]);
  expect(await eventProjectCandidates(f.db, "cl-owner", tenant, event, "linked")).toEqual([]);
  // A member reads projects but not a draft event; a Projects-only collaborator has no event right.
  expect(await status(listEventProjects(f.db, "cl-member", tenant, event))).toBe(404);
  expect(await status(listEventProjects(f.db, "cl-campaigns", tenant, event))).toBe(404);
  // No project right (Events only), and another ministry's owner: refused by the function itself, not only by the route.
  const raw = async (user: string, ministry: string, asked = ministry) => (await withTenant(f.db, user, ministry, "workspace:read", (tx) => tx.execute<{ v: unknown }>(sql`select public.event_projects(${asked}::uuid, ${event}::uuid) as v`))).rows[0].v;
  await f.db.insert(users).values({ id: "cl-events", name: "cl-events", email: "cl-events@example.test", emailVerified: true });
  await putMember(f.db, "cl-owner", tenant, "cl-events@example.test", "viewer");
  await changeMemberAccess(f.db, "cl-owner", tenant, { userId: "cl-events", role: "collaborator", grants: { communities: "manage" } });
  expect(await raw("cl-owner", tenant)).toHaveLength(1);
  expect(await raw("cl-events", tenant)).toBeNull();
  expect(await status(listEventProjects(f.db, "cl-events", tenant, event))).toBe(403);
  expect(await raw("cl-other", other)).toBeNull();
  expect(await raw("cl-other", other, tenant)).toBeNull();
  expect(await status(listEventProjects(f.db, "cl-other", tenant, event))).toBeGreaterThanOrEqual(403);
  await expect(f.db.execute(sql`select * from campaign_event_links`)).rejects.toThrow();
});

it("puts the links a person made in their download, and keeps them without a name when the account is deleted", async () => {
  await f.db.insert(users).values({ id: "cl-leaver", name: "cl-leaver", email: "cl-leaver@example.test", emailVerified: true });
  await putMember(f.db, "cl-owner", tenant, "cl-leaver@example.test", "member");
  const person = (await f.admin.query("insert into contacts (tenant_id, name) values ($1,'Kept person') returning id", [tenant])).rows[0].id as string;
  await link("cl-leaver", "person", person);
  const exported = async () => (await withUser(f.db, "cl-leaver", (tx) => tx.execute<{ v: { data: { projectLinks: { kind: string; projectId: string }[] } } }>(sql`select public.account_export() as v`))).rows[0].v;
  expect(JSON.stringify(await exported())).toContain(`"projectId":"${campaign}"`);
  const { rows: [deleted] } = await withUser(f.db, "cl-leaver", (tx) => tx.execute<{ v: { outcome: string } }>(sql`select public.account_delete('DELETE') as v`));
  expect(deleted.v.outcome).toBe("deleted");
  expect((await f.admin.query("select created_by from campaign_links where contact_id=$1", [person])).rows).toEqual([{ created_by: null }]);
});

it("marks a linked person as a partner and back, only for a person and only by who may link (U07-05)", async () => {
  const fresh = await one("insert into campaigns (tenant_id, owner_user_id, type, name, idempotency_key, fingerprint) values ($1,'cl-owner','conference','Partner project',$2,repeat('a',64)) returning id", [tenant, randomUUID()]);
  const contact = await one("insert into contacts (tenant_id, name) values ($1,'Synthetic partner') returning id", [tenant]);
  await link("cl-owner", "person", contact, true, fresh);
  const mark = (user: string, partner: boolean, kind = "person", targetId = contact) => changeCampaignLink(f.db, user, tenant, fresh, { kind, targetId, linked: true, partner });
  expect((await mark("cl-owner", true)).links.find((row) => row.targetId === contact)).toMatchObject({ partner: true });
  expect(await status(mark("cl-viewer", false))).toBe(403);
  expect((await mark("cl-owner", false)).links.find((row) => row.targetId === contact)).not.toHaveProperty("partner");
  await expect(Promise.resolve().then(() => mark("cl-owner", true, "file", file))).rejects.toThrow();
});
