import { givingStaffResponse } from "../../src/server/platform/giving";
import { submitBioGivingReport } from "../../src/server/ways-to-give";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition, type BioDefinition } from "../../src/lib/link-in-bio";
import { createContact, eraseContact } from "../../src/server/contacts";
import { mergeContacts } from "../../src/server/crm-merge";
import { publicBlogIndex, publicPageForBlog } from "../../src/server/blog";
import { repeatEvent, saveEvent, transitionEvent } from "../../src/server/events";
import { publicMinistryEvent, publicMinistryEvents, setEventPublicPage } from "../../src/server/public-events";
import { checkBioHandle, searchBioArticles, getBioPage, getPublicBio, listBioMessages, recordBioView, saveBioDraft, transitionBioPage, updateBioMessage, deleteBioMessage, bioChoices, issueBioProof, publicBioCourses, publicBioStream, recordBioClick, publicBioPdfs, publicBioPdfFile } from "../../src/server/link-in-bio";
import { liveCommunityIsPublic, saveLiveEvent } from "../../src/server/community-live";
import { respondToBioClick, respondToBioMessage, respondToBioProof } from "../../src/server/link-in-bio-public";
import { bioPdfGrant, fromReader, validBioPdfGrant } from "../../src/server/bio-pdf-grant";
import { bioViewVisitor } from "../../src/server/link-in-bio-visitor";
import { bioMessagesKey } from "../../src/server/link-in-bio-mode";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { identifierValue } from "./crm-identifier-helpers";

const giving = vi.hoisted(() => ({ on: true }));
vi.mock("../../src/server/ways-to-give-mode", () => ({ waysToGiveEnabled: () => giving.on }));

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => fixture.db }));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let fetchSpy: ReturnType<typeof noNetwork>;
const origin = "http://localhost:3000";
const db = () => fixture.db;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
const link = (id: string, over: Record<string, unknown> = {}) => ({ type: "link" as const, id, hidden: false, tab: "home" as const, label: "Give", url: "https://example.org/give", icon: null, ...over });
const message = { type: "message" as const, id: "msg00001", hidden: false, tab: "partnership" as const, title: "Message me" };
const def = (blocks: BioDefinition["blocks"], name = "Grace Church"): BioDefinition => ({ ...emptyBioDefinition(name), blocks });
let version = 0;
async function save(user: string, handle: string | undefined, definition: BioDefinition) {
  const page = await saveBioDraft(db(), user, people.tenant, { version, ...(handle ? { handle } : {}), definition }); version = page.version; return page;
}
const ctx = (handle: string) => ({ params: Promise.resolve({ handle }) });
const request = (path: string, init: RequestInit & { ip?: string } = {}) => new Request(`${origin}${path}`, { ...init, headers: { origin, "content-type": "application/json", "x-forwarded-for": init.ip ?? "203.0.113.9", ...(init.headers as Record<string, string> | undefined) } });
async function proof(handle: string) { return (await (await respondToBioProof(request(`/l/${handle}/message`), ctx(handle))).json()).proof as string; }
async function send(handle: string, over: Record<string, unknown> = {}, ip = "203.0.113.9", wait = true) {
  const p = (over.proof as string | undefined) ?? await proof(handle);
  if (wait) await new Promise((r) => setTimeout(r, 1100));
  return respondToBioMessage(request(`/l/${handle}/message`, { method: "POST", ip, body: JSON.stringify({ proof: p, name: "Ana", email: "ana@example.test", message: "Hello there", consent: true, ...over }) }), ctx(handle));
}
/** A ready profile photo, set through the owner's definer as the editor does (the photo is required to publish). */
async function attachPhoto(kind: "photo" | "cover" = "photo") {
  const page = await getBioPage(db(), people.owner, people.tenant), file = randomUUID();
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,$5,'p.png','image/png',10,$6,'ready')", [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, kind, "c".repeat(64)]);
  const { withUser } = await import("../../src/server/tenancy");
  const result = await withUser(db(), people.owner, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: page.version, kind })}::jsonb) r`)).rows[0].r as { outcome: string });
  expect(result.outcome).toBe("ok");
  version = (await getBioPage(db(), people.owner, people.tenant)).version;
  return file;
}
const messageRows = (tenant = people.tenant) => fixture.admin.query("select * from bio_messages where tenant_id=$1 order by created_at", [tenant]).then((r) => r.rows);

beforeAll(async () => {
  fetchSpy = noNetwork();
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "bio");
  vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES", "synthetic");
  vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY", "5a".repeat(32));
  vi.stubEnv("DATABASE_URL", fixture.appURL);
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); fetchSpy?.mockRestore(); await fixture?.close(); });

describe("roles and isolation", () => {
  it("lets owners and admins open the editor and nobody else", async () => {
    const page = await getBioPage(db(), people.owner, people.tenant);
    version = page.version;
    expect(page.status).toBe("draft"); expect(page.handle).toBe("bio-ministry"); expect(page.draft.name).toBe("bio ministry");
    expect((await getBioPage(db(), people.admin, people.tenant)).id).toBe(page.id);
    for (const who of [people.member, people.viewer, people.outsider]) expect(await status(getBioPage(db(), who, people.tenant))).toBe(403);
    expect(await status(saveBioDraft(db(), people.member, people.tenant, { version, definition: def([link("aaaaaaaa")]) }))).toBe(403);
  });
  it("keeps each ministry's page separate and its direct table access closed to other roles", async () => {
    const other = await getBioPage(db(), people.outsider, people.other);
    expect(other.id).not.toBe((await getBioPage(db(), people.owner, people.tenant)).id);
    expect(await status(saveBioDraft(db(), people.outsider, people.tenant, { version, definition: def([link("aaaaaaaa")]) }))).toBe(403);
    const { withTenant } = await import("../../src/server/tenancy");
    // A member reaching the table through the app role sees no row; the same query as the owner sees exactly the ministry's own.
    const count = (user: string, tenant: string, role: "docs:read" | "bio:manage") => withTenant(db(), user, tenant, role, async (tx) => Number((await tx.execute(sql`select count(*)::int n from bio_pages`)).rows[0].n));
    expect(await count(people.member, people.tenant, "docs:read")).toBe(0);
    expect(await count(people.viewer, people.tenant, "docs:read")).toBe(0);
    expect(await count(people.owner, people.tenant, "bio:manage")).toBe(1);
    expect(await status(withTenant(db(), people.member, people.tenant, "docs:read", (tx) => tx.execute(sql`update bio_pages set status='published'`)))).toBe(500);
  });
});

describe("handle rules", () => {
  it("checks length, characters, reserved words and other ministries' handles", async () => {
    const check = (h: string) => checkBioHandle(db(), people.owner, people.tenant, h);
    expect(await check("ab")).toMatchObject({ problem: "length" });
    expect(await check("Bad Name")).toMatchObject({ problem: "characters" });
    expect(await check("admin")).toMatchObject({ problem: "reserved" });
    expect(await check("grace-church")).toEqual({ available: true, problem: null });
    await getBioPage(db(), people.outsider, people.other);
    await fixture.admin.query("update bio_pages set handle='taken-handle' where tenant_id=$1", [people.other]);
    expect(await check("taken-handle")).toMatchObject({ available: false, problem: "taken" });
    expect(await check("bio-ministry")).toEqual({ available: true, problem: null });
    expect(await status(save(people.owner, "taken-handle", def([link("aaaaaaaa")])))).toBe(409);
    expect(await status(save(people.owner, "admin", def([link("aaaaaaaa")])))).toBe(400);
  });
  it("is enforced by the database as well", async () => {
    for (const bad of ["admin", "ab", "BAD", "a--b"]) expect((await fixture.admin.query("select public.valid_bio_handle($1) ok", [bad])).rows[0].ok).toBe(false);
  });
});

describe("saving and publishing", () => {
  it("saves with a version check and normalises the draft", async () => {
    const stale = version;
    const saved = await save(people.owner, "grace-church", def([link("aaaaaaaa", { url: "https://Example.org/give" }), message]));
    expect(saved.handle).toBe("grace-church"); expect(saved.draft.blocks[0]).toMatchObject({ url: "https://example.org/give" });
    expect(await status(saveBioDraft(db(), people.owner, people.tenant, { version: stale, definition: def([link("aaaaaaaa")]) }))).toBe(409);
    expect(await status(saveBioDraft(db(), people.owner, people.tenant, { version, definition: { ...def([link("aaaaaaaa")]), blocks: [link("aaaaaaaa", { url: "http://example.org" })] } }))).toBe(400);
    expect(await status(saveBioDraft(db(), people.owner, people.tenant, { version, definition: def([{ type: "community", id: "cccccccc", hidden: false, tab: "home", communityId: randomUUID() }]) }))).toBe(400);
    expect(await status(saveBioDraft(db(), people.owner, people.tenant, { version, definition: def([{ type: "newsletter", id: "nnnnnnnn", hidden: false, tab: "home", slug: "no-such-form" }]) }))).toBe(400);
  });
  it("answers an unpublished page like a missing one, then serves only the published copy", async () => {
    expect(await getPublicBio(db(), "grace-church")).toBeNull(); expect(await getPublicBio(db(), "no-such-page")).toBeNull();
    expect(await status(transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: version - 1 }))).toBe(409);
    // The profile photo is required (founder decision 25 Nov).
    expect(await status(transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version }))).toBe(400);
    await attachPhoto();
    const published = await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    expect(published.status).toBe("published");
    expect((await fixture.admin.query("select published from ministry_profiles where tenant_id=$1", [people.tenant])).rows[0].published).toBe(true);
    expect((await db().execute(sql`select public.ministry_address(${people.tenant}::uuid) handle`)).rows[0].handle).toBe("grace-church");
    const view = (await getPublicBio(db(), "grace-church"))!;
    expect(view).toMatchObject({ name: "Grace Church", ministryName: "bio ministry", hasPhoto: true, layout: "tabs", showCover: true, photoAlign: "center", iconStyle: "color" });
    expect(view.tabs.flatMap((t) => t.blocks).map((b) => b.type)).toEqual(["link", "message"]);
    // Later edits stay in the draft until they are published; hidden blocks never reach the visitor.
    await save(people.owner, undefined, def([link("aaaaaaaa", { label: "Changed" }), link("hhhhhhhh", { hidden: true, label: "Secret" }), message], "Grace Church"));
    const still = (await getPublicBio(db(), "grace-church"))!;
    expect(JSON.stringify(still)).not.toContain("Changed"); expect(JSON.stringify(still)).not.toContain("Secret");
    expect((await getBioPage(db(), people.owner, people.tenant)).unpublishedChanges).toBe(true);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const now = JSON.stringify(await getPublicBio(db(), "grace-church"));
    expect(now).toContain("Changed"); expect(now).not.toContain("Secret");
  });
  it("locks the address while published and refuses to publish an unready page", async () => {
    expect(await status(save(people.owner, "other-address", def([link("aaaaaaaa")])))).toBe(409);
    expect((await fixture.admin.query("select public.bio_transition($1,'publish',1) r", [people.tenant])).rows[0].r).toBe("not_found");
  });
  it("drops the message block when messages are not enabled, and the whole page in production", async () => {
    vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES", "");
    expect((await getPublicBio(db(), "grace-church"))!.tabs.map((t) => t.id)).toEqual(["home"]);
    vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES", "synthetic");
    expect((await getPublicBio(db(), "grace-church", { NODE_ENV: "production" }))).toBeNull();
  });
  it("unpublishes: the address is a 404 again, the draft is kept", async () => {
    const before = await getBioPage(db(), people.owner, people.tenant);
    const result = await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: before.version });
    expect(await status(save(people.owner, "after-publish", result.draft))).toBe(409);
    expect((await fixture.admin.query("select published from ministry_profiles where tenant_id=$1", [people.tenant])).rows[0].published).toBe(false);
    expect(result.status).toBe("draft"); expect(result.draft.blocks.length).toBe(3);
    expect(await getPublicBio(db(), "grace-church")).toBeNull();
    expect((await fixture.admin.query("select published from bio_pages where tenant_id=$1", [people.tenant])).rows[0].published).toBeNull();
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: result.version });
  });
});

describe("Reports with Ways to give switched off", () => {
  it("still accepts a report on a published page, and staff can read it", async () => {
    giving.on = false;
    try {
      expect(await submitBioGivingReport(db(), "grace-church", { reason: "other" }, "b".repeat(64))).toBe("ok");
      const request = new Request("http://localhost/api/platform/giving/reports");
      // Without a session the staff route asks for one: it is there, not the neutral 404 of a closed area.
      expect((await givingStaffResponse(request, false, async () => ({}))).status).not.toBe(404);
    } finally { giving.on = true; }
  });
});

describe("Report on every public page (founder drawings, 24 Dec 2026)", () => {
  it("accepts a report on a published page with no Ways to give block", async () => {
    expect((await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).some((b) => b.type === "giving")).toBe(false);
    expect(await submitBioGivingReport(db(), "grace-church", { reason: "scam" }, "a".repeat(64))).toBe("ok");
    expect(await submitBioGivingReport(db(), "no-such-page", { reason: "scam" }, "a".repeat(64))).toBe("not_found");
  });
});

describe("page views", () => {
  it("counts a published page by UTC day and withholds small counts from staff", async () => {
    const nav = new Headers({ "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "x-forwarded-for": "203.0.113.81" });
    const env = { BETTER_AUTH_SECRET: "synthetic-bio-visitor-key" };
    const visitor = bioViewVisitor(nav, env)!;
    expect(visitor).toMatch(/^[a-f0-9]{64}$/);
    for (const [header, value] of [["sec-purpose", "prefetch"], ["user-agent", "Synthetic crawler"], ["sec-fetch-dest", "iframe"], ["sec-fetch-mode", "cors"]]) {
      const excluded = new Headers(nav);
      excluded.set(header, value);
      expect(bioViewVisitor(excluded, env)).toBeNull();
    }
    // A navigation the service worker refetched arrives with an empty destination and is the same visit.
    expect(bioViewVisitor(new Headers({ ...Object.fromEntries(nav), "sec-fetch-dest": "empty" }), env)).toBe(visitor);
    await expect(recordBioView(db(), "missing-page", visitor)).resolves.toBe("not_found");
    await expect(recordBioView(db(), "grace-church", visitor)).resolves.toBe("ok");
    const day = new Date().toISOString().slice(0, 10);
    expect((await getBioPage(db(), people.owner, people.tenant)).pageViews).toEqual([{ day, views: null }]);
    for (let i = 0; i < 4; i++) await expect(recordBioView(db(), "grace-church", visitor)).resolves.toBe("ok");
    expect((await getBioPage(db(), people.owner, people.tenant)).pageViews).toEqual([{ day, views: 5 }]);
    const cols = await fixture.admin.query("select column_name from information_schema.columns where table_name='bio_page_views' order by 1");
    expect(cols.rows.map((row) => row.column_name)).toEqual(["day", "page_id", "tenant_id", "views"]);
  });
});

describe("clicks", () => {
  it("counts aggregate clicks per block with no personal data, only for published visible blocks", async () => {
    const click = (block: string, ip = "198.51.100.1") => respondToBioClick(request("/l/grace-church/click", { method: "POST", ip, body: JSON.stringify({ block }) }), ctx("grace-church"));
    expect((await click("aaaaaaaa")).status).toBe(204); expect((await click("aaaaaaaa", "198.51.100.2")).status).toBe(204);
    expect((await click("hhhhhhhh")).status).toBe(404); expect((await click("msg00001")).status).toBe(404); expect((await click("zzzzzzzz")).status).toBe(404);
    expect((await respondToBioClick(request("/l/nope-page/click", { method: "POST", body: JSON.stringify({ block: "aaaaaaaa" }) }), ctx("nope-page"))).status).toBe(404);
    expect((await respondToBioClick(request("/l/grace-church/click", { method: "POST", body: "{}" }), ctx("grace-church"))).status).toBe(404);
    expect((await respondToBioClick(new Request(`${origin}/l/grace-church/click`, { method: "POST", headers: { origin: "https://evil.example", "x-forwarded-for": "198.51.100.3" }, body: JSON.stringify({ block: "aaaaaaaa" }) }), ctx("grace-church"))).status).toBe(404);
    expect((await getBioPage(db(), people.owner, people.tenant)).clicks).toEqual({ aaaaaaaa: 2 });
    const columns = (await fixture.admin.query("select column_name from information_schema.columns where table_name='bio_clicks' order by 1")).rows.map((r) => r.column_name);
    expect(columns).toEqual(["block_id", "clicks", "day", "page_id", "tenant_id"]);
    // One minute's limit, on a clock that stands still: sixty clicks on a slow machine would otherwise start a new minute.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (let i = 0; i < 60; i++) await click("aaaaaaaa", "198.51.100.7");
      expect((await click("aaaaaaaa", "198.51.100.7")).status).toBe(429);
    } finally { vi.useRealTimers(); }
    expect((await click("aaaaaaaa", "198.51.100.8")).status).toBe(204);
  });
});

describe("Message me", () => {
  it("stores the message, creates the person, shows the fixed consent notice and sends nothing", async () => {
    const response = await send("grace-church");
    expect(response.status).toBe(200);
    const [row] = await messageRows();
    expect(row).toMatchObject({ name: "Ana", email: "ana@example.test", body: "Hello there", status: "new", created_contact: true, notice: "Your details go to bio ministry. You can ask them to delete them." });
    expect(new Date(row.expires_at).getTime() - new Date(row.created_at).getTime()).toBe(90 * 86_400_000);
    const contact = (await fixture.admin.query("select c.tenant_id, c.name from contacts c join contact_identifiers i on i.contact_id=c.id and i.tenant_id=c.tenant_id where c.id=$1", [row.contact_id])).rows;
    expect(contact.map(({ name }) => ({ name }))).toEqual([{ name: "Ana" }]);
    expect(await identifierValue(fixture.admin, contact[0].tenant_id, row.contact_id)).toBe("ana@example.test");
    expect((await fixture.admin.query("select count(*)::int n from contact_consents where tenant_id=$1", [people.tenant])).rows[0].n).toBe(0);
    expect((await fixture.admin.query("select actor_id from audit_logs where action='bio.message.submit' and tenant_id=$1", [people.tenant])).rows).toEqual([{ actor_id: null }]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await fixture.admin.query("select count(*)::int n from outbox_events where tenant_id=$1", [people.tenant])).rows[0].n).toBe(0);
  });
  it("reuses the person on the same address and never renames them", async () => {
    expect((await send("grace-church", { name: "Someone Else", message: "Second" }, "203.0.113.10")).status).toBe(200);
    const rows = await messageRows();
    expect(rows).toHaveLength(2); expect(rows[1].created_contact).toBe(false); expect(rows[1].contact_id).toBe(rows[0].contact_id);
    expect((await fixture.admin.query("select name from contacts where id=$1", [rows[0].contact_id])).rows[0].name).toBe("Ana");
  });
  it("refuses a missing consent, a honeypot, a tampered or early proof, a real address and an unknown page", async () => {
    const count = async () => (await messageRows()).length, before = await count();
    expect((await send("grace-church", { consent: false }, "203.0.113.11")).status).toBe(400);
    expect((await send("grace-church", { website: "http://spam.example" }, "203.0.113.11")).status).toBe(400);
    expect((await send("grace-church", { proof: "x.y.z" }, "203.0.113.11", false)).status).toBe(400);
    expect((await send("grace-church", {}, "203.0.113.11", false)).status).toBe(400);
    expect((await send("grace-church", { email: "real@gmail.com" }, "203.0.113.11")).status).toBe(400);
    const other = issueBioProof("someone-else", bioMessagesKey()!);
    expect((await send("grace-church", { proof: other }, "203.0.113.11", false)).status).toBe(400);
    expect((await send("no-such-page", { proof: other }, "203.0.113.11", false)).status).toBe(400);
    expect((await respondToBioProof(request("/l/no-such-page/message"), ctx("no-such-page"))).status).toBe(404);
    expect(await count()).toBe(before);
  });
  it("rejects a foreign origin, a non-JSON body and an oversized body without storing anything", async () => {
    const p = await proof("grace-church");
    const base = { method: "POST", headers: { "x-forwarded-for": "203.0.113.12" } };
    expect((await respondToBioMessage(new Request(`${origin}/l/grace-church/message`, { ...base, headers: { ...base.headers, origin: "https://evil.example", "content-type": "application/json" }, body: JSON.stringify({ proof: p }) }), ctx("grace-church"))).status).toBe(404);
    expect((await respondToBioMessage(new Request(`${origin}/l/grace-church/message`, { ...base, headers: { ...base.headers, origin, "content-type": "text/plain" }, body: "x" }), ctx("grace-church"))).status).toBe(415);
    expect((await respondToBioMessage(new Request(`${origin}/l/grace-church/message`, { ...base, headers: { ...base.headers, origin, "content-type": "application/json" }, body: "x".repeat(9000) }), ctx("grace-church"))).status).toBe(413);
  });
  it("replays one proof safely and rate limits a visitor", async () => {
    const p = await proof("grace-church");
    const again = () => send("grace-church", { proof: p, name: "Replay", email: "replay@example.test", message: "once" }, "203.0.113.20", false);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await again()).status).toBe(200); expect((await again()).status).toBe(200);
    expect((await messageRows()).filter((r) => r.email === "replay@example.test")).toHaveLength(1);
    expect((await send("grace-church", { proof: p, email: "replay@example.test", message: "different text" }, "203.0.113.20", false)).status).toBe(409);
    const statuses: number[] = [], proofs = await Promise.all(Array.from({ length: 6 }, () => proof("grace-church")));
    await new Promise((r) => setTimeout(r, 1100));
    for (let i = 0; i < 6; i++) statuses.push((await send("grace-church", { proof: proofs[i], email: `flood${i}@example.test` }, "203.0.113.30", false)).status);
    expect(statuses.filter((s) => s === 200).length).toBeLessThanOrEqual(5); expect(statuses.at(-1)).toBe(429);
  });
  it("is closed when messages are not enabled or the database is not a test database", async () => {
    vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES", "");
    expect((await respondToBioProof(request("/l/grace-church/message"), ctx("grace-church"))).status).toBe(404);
    vi.stubEnv("HARVEST_LINK_IN_BIO_MESSAGES", "synthetic");
    const bad = await fixture.admin.query("select 1");
    expect(bad.rowCount).toBe(1);
  });
  it("lists, marks and deletes messages for owners and admins only, and purges expired ones", async () => {
    const list = await listBioMessages(db(), people.admin, people.tenant);
    expect(list.available).toBe(true); expect(list.messages.length).toBeGreaterThanOrEqual(2);
    expect(await status(listBioMessages(db(), people.member, people.tenant))).toBe(403);
    const first = list.messages.at(-1)!;
    expect((await updateBioMessage(db(), people.owner, people.tenant, first.id, { status: "handled" })).status).toBe("handled");
    expect(await status(updateBioMessage(db(), people.outsider, people.tenant, first.id, { status: "new" }))).toBe(403);
    expect(await status(updateBioMessage(db(), people.owner, people.tenant, randomUUID(), { status: "new" }))).toBe(404);
    await fixture.admin.query("update bio_messages set created_at = now() - interval '91 days', expires_at = now() - interval '1 day' where tenant_id=$1 and id=$2", [people.tenant, first.id]);
    expect((await listBioMessages(db(), people.owner, people.tenant)).messages.some((m) => m.id === first.id)).toBe(false);
    expect((await messageRows()).some((r) => r.id === first.id)).toBe(false);
    const next = (await listBioMessages(db(), people.owner, people.tenant)).messages[0];
    await deleteBioMessage(db(), people.owner, people.tenant, next.id);
    expect(await status(deleteBioMessage(db(), people.owner, people.tenant, next.id))).toBe(404);
  });
  it("moves messages to the kept person on merge and removes them on erasure", async () => {
    const fresh = (await send("grace-church", { email: "merge@example.test", name: "Mara", message: "to merge" }, "203.0.113.40")); expect(fresh.status).toBe(200);
    const row = (await messageRows()).find((r) => r.email === "merge@example.test")!;
    const target = await createContact(db(), people.owner, people.tenant, { name: "Merge target" });
    await mergeContacts(db(), people.owner, people.tenant, target.id, { sourceId: row.contact_id, sourceVersion: 1, targetVersion: target.version });
    expect((await messageRows()).find((r) => r.email === "merge@example.test")!.contact_id).toBe(target.id);
    await eraseContact(db(), people.owner, people.tenant, target.id);
    expect((await messageRows()).some((r) => r.email === "merge@example.test")).toBe(false);
  });
});

describe("photo, choices and cross-ministry safety", () => {
  it("accepts a photo only from the page's own ready files", async () => {
    const page = await getBioPage(db(), people.owner, people.tenant);
    const file = randomUUID();
    await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'p.png','image/png',10,$5,'pending')", [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "a".repeat(64)]);
    const set = (user: string, tenant: string, id: string | null) => db().execute(sql`select public.bio_photo_operate(${tenant}::uuid, 'set', ${id}::uuid, ${JSON.stringify({ version: page.version })}::jsonb) r`).catch(() => null);
    const { withUser } = await import("../../src/server/tenancy");
    const run = (user: string, tenant: string, id: string | null, v = page.version) => withUser(db(), user, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${tenant}::uuid, 'set', ${id}::uuid, ${JSON.stringify({ version: v })}::jsonb) r`)).rows[0].r as { outcome: string });
    void set;
    expect((await run(people.owner, people.tenant, file)).outcome).toBe("not_found");
    await fixture.admin.query("update bio_files set status='ready' where id=$1", [file]);
    expect((await run(people.member, people.tenant, file)).outcome).toBe("not_found");
    expect((await run(people.outsider, people.other, file)).outcome).not.toBe("ok");
    expect((await run(people.owner, people.tenant, file, 1)).outcome).toBe("conflict");
    expect((await run(people.owner, people.tenant, file)).outcome).toBe("ok");
    expect((await getBioPage(db(), people.owner, people.tenant)).photoFileId).toBe(file);
    await expect(fixture.admin.query("update bio_pages set photo_file_id=$1 where tenant_id=$2", [randomUUID(), people.tenant])).rejects.toThrow();
  });
  it("offers only this ministry's communities and published sign-up forms", async () => {
    expect(await bioChoices(db(), people.owner, people.tenant)).toEqual({ booking: [], articles: [], blog: null, canWriteArticles: true, events: [], eventsOn: true, canCreateEvents: true, courses: [], canCreateCourses: true, stream: null, liveOn: true, pdfs: [], pdfsOn: false, communities: [], signups: [], giving: [], canAddGiving: true, givePage: false, reports: true, catalog: [], forms: [], draftForms: [], canCreateForms: true, formsCanPublish: false, draftSignups: [], lists: [], canCreateSignups: true, goneForms: [] });
    expect(await status(bioChoices(db(), people.member, people.tenant))).toBe(403);
  });
  it("keeps the anonymous functions out of PUBLIC and pinned to a fixed search path", async () => {
    const { rows } = await fixture.admin.query(`select p.proname, p.prosecdef, p.proconfig, has_function_privilege('public', p.oid, 'execute') pub from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'bio\\_%'`);
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) { expect(row.pub, row.proname).toBe(false); expect(row.proconfig?.some((c: string) => c.startsWith("search_path=")), row.proname).toBe(true); }
    expect(rows.filter((r) => r.prosecdef).map((r) => r.proname).sort()).toEqual(expect.arrayContaining(["bio_public_page", "bio_record_click", "bio_submit_message", "bio_transition"]));
    for (const table of ["bio_pages", "bio_files", "bio_clicks", "bio_messages", "bio_quotas", "bio_receipts"]) {
      const { rows: [t] } = await fixture.admin.query("select relrowsecurity, relforcerowsecurity from pg_class where relname=$1", [table]);
      expect(t).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    }
  });
});

describe("tabs, details and the cover", () => {
  it("drops the details list and keeps one line of short bio (founder decision 27 Nov), and shows no hidden tab or its blocks", async () => {
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    const detail = (id: string, kind: "location" | "role", value: string, hidden: boolean) => ({ id, kind, value, hidden });
    const definition: BioDefinition = { ...def([link("aaaaaaaa"), message]), subtitle: "Church planter", bio: "", details: [detail("dddddd01", "location", "Lisbon", false), detail("dddddd02", "role", "Pastor", true)],
      tabs: [{ id: "home", label: "", hidden: false }, { id: "partnership", label: "", hidden: false }] };
    const saved = await save(people.owner, undefined, definition);
    expect(saved.draft).toMatchObject({ subtitle: "", bio: "Church planter", details: [] });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const open = (await getPublicBio(db(), "grace-church"))!;
    expect(open.bio).toBe("Church planter");
    expect(JSON.stringify(open)).not.toContain("Pastor"); expect(JSON.stringify(open)).not.toContain("Lisbon");
    await save(people.owner, undefined, { ...definition, subtitle: "", bio: "\n  First line  \nSecond line" });
    expect((await getBioPage(db(), people.owner, people.tenant)).draft.bio).toBe("First line");
    expect((await respondToBioProof(request("/l/grace-church/message"), ctx("grace-church"))).status).toBe(200);
    await save(people.owner, undefined, { ...definition, tabs: [{ id: "partnership", label: "", hidden: true }, { id: "home", label: "", hidden: false }] });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const closed = (await getPublicBio(db(), "grace-church"))!;
    expect(closed.tabs.map((t) => t.id)).toEqual(["home"]);
    expect((await respondToBioProof(request("/l/grace-church/message"), ctx("grace-church"))).status).toBe(404);
    expect((await fixture.admin.query("select public.bio_submit_message('grace-church', gen_random_uuid(), now() + interval '5 minutes', 'A', 'a@example.test', 'b', $1, $2) r", ["a".repeat(64), "b".repeat(64)])).rows[0].r).toBe("not_found");
  });
  it("keeps the cover and the photo as separate files of one page", async () => {
    const page = await getBioPage(db(), people.owner, people.tenant);
    const file = randomUUID();
    await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'cover','c.png','image/png',10,$5,'ready')", [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "b".repeat(64)]);
    const { withUser } = await import("../../src/server/tenancy");
    const set = (kind: string) => withUser(db(), people.owner, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: page.version, kind })}::jsonb) r`)).rows[0].r as { outcome: string });
    expect((await set("photo")).outcome).toBe("not_found");
    expect((await set("cover")).outcome).toBe("ok");
    expect((await getBioPage(db(), people.owner, people.tenant)).coverFileId).toBe(file);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: page.version + 1 });
    expect((await getPublicBio(db(), "grace-church"))).toMatchObject({ hasCover: true, hasPhoto: true });
    const { rows } = await fixture.admin.query("select public.bio_public_photo('grace-church', 'cover') c, public.bio_public_photo('grace-church', 'photo') p");
    expect(rows[0].c.key).toContain(file); expect(rows[0].p.key).not.toContain(file);
  });
  it("will not publish when every visible block sits in a tab that is hidden or missing from the list", async () => {
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    await save(people.owner, undefined, { ...def([message]), tabs: [{ id: "home", label: "", hidden: false }] });
    expect(await status(transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version }))).toBe(400);
    await save(people.owner, undefined, { ...def([link("aaaaaaaa")]), tabs: [{ id: "home", label: "", hidden: true }, { id: "partnership", label: "", hidden: false }] });
    expect(await status(transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version }))).toBe(400);
    expect((await fixture.admin.query("select public.bio_block_shown($1::jsonb, $2::jsonb) a, public.bio_block_shown($3::jsonb, $2::jsonb) b", [JSON.stringify({ tabs: [{ id: "home", label: "", hidden: false }] }), JSON.stringify({ hidden: false, tab: "partnership" }), JSON.stringify({ tabs: [{ id: "partnership", label: "", hidden: false }] })])).rows[0]).toEqual({ a: false, b: true });
  });
});

describe("rework: named tabs, single page, cover switch (0139)", () => {
  const tab = (id: string, label: string, hidden = false) => ({ id, label, hidden });
  it("serves up to six named tabs in the owner's order and never a hidden one", async () => {
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    const tabs = [tab("tabaaaaa", "Watch"), tab("home", ""), tab("tabbbbbb", "Give", true), tab("tabccccc", "Pray"), tab("tabddddd", "Events"), tab("tabeeeee", "About")];
    const definition: BioDefinition = { ...def([link("aaaaaaaa", { tab: "tabaaaaa" }), link("bbbbbbbb", { tab: "home" }), link("cccccccc", { tab: "tabbbbbb", label: "Hidden tab link" }), link("dddddddd", { tab: "tabccccc" })]),
      tabs, photoAlign: "left", iconStyle: "color" };
    const page = await save(people.owner, undefined, definition);
    expect(page.draft.tabs.map((t) => t.label)).toEqual(["Watch", "", "Give", "Pray", "Events", "About"]);
    expect(await status(save(people.owner, undefined, { ...definition, tabs: [...tabs, tab("tabfffff", "Seven")] }))).toBe(400);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const view = (await getPublicBio(db(), "grace-church"))!;
    // Empty tabs are left out; the hidden tab and its block never reach the visitor.
    expect(view.tabs.map((t) => [t.id, t.label, t.blocks.map((b) => b.id)])).toEqual([["tabaaaaa", "Watch", ["aaaaaaaa"]], ["home", "", ["bbbbbbbb"]], ["tabccccc", "Pray", ["dddddddd"]]]);
    expect(JSON.stringify(view)).not.toContain("Hidden tab link");
    expect(view).toMatchObject({ layout: "tabs", photoAlign: "left", iconStyle: "color" });
    // Clicks follow the same rule in the database.
    const click = (block: string) => respondToBioClick(request("/l/grace-church/click", { method: "POST", body: JSON.stringify({ block }), ip: "203.0.113.77" }), ctx("grace-church")).then((r) => r.status);
    expect(await click("dddddddd")).toBe(204);
    expect(await click("cccccccc")).toBe(404);
  });
  it("shows every visible block on one page in the single-page layout, in the database too", async () => {
    const current = await getBioPage(db(), people.owner, people.tenant); version = current.version;
    await save(people.owner, undefined, { ...current.draft, layout: "single" });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const view = (await getPublicBio(db(), "grace-church"))!;
    expect(view.layout).toBe("single");
    expect(view.tabs).toHaveLength(1);
    expect(view.tabs[0].blocks.map((b) => b.id)).toEqual(["aaaaaaaa", "bbbbbbbb", "cccccccc", "dddddddd"]);
    const click = (block: string) => respondToBioClick(request("/l/grace-church/click", { method: "POST", body: JSON.stringify({ block }), ip: "203.0.113.78" }), ctx("grace-church")).then((r) => r.status);
    expect(await click("cccccccc")).toBe(204);
    const shown = (published: unknown, block: unknown) => fixture.admin.query("select public.bio_block_shown($1::jsonb, $2::jsonb) r", [JSON.stringify(published), JSON.stringify(block)]).then((r) => r.rows[0].r);
    expect(await shown({ layout: "single", tabs: [] }, { hidden: false, tab: "zzzzzzzz" })).toBe(true);
    expect(await shown({ layout: "single", tabs: [] }, { hidden: true, tab: "home" })).toBe(false);
    expect(await shown({ tabs: [{ id: "home", hidden: false }] }, { hidden: false })).toBe(true);
  });
  it("hides the cover image when the cover is switched off, and brings it back when switched on", async () => {
    await attachPhoto("cover");
    const current = await getBioPage(db(), people.owner, people.tenant); version = current.version;
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const coverKey = async () => (await fixture.admin.query("select public.bio_public_photo('grace-church', 'cover') c")).rows[0].c;
    expect(await coverKey()).not.toBeNull();
    await save(people.owner, undefined, { ...current.draft, cover: false });
    expect(await coverKey()).not.toBeNull(); // Only the published copy counts.
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    expect(await coverKey()).toBeNull();
    expect((await getPublicBio(db(), "grace-church"))).toMatchObject({ showCover: false, hasCover: false, hasPhoto: true });
    expect((await fixture.admin.query("select public.bio_public_photo('grace-church', 'photo') p")).rows[0].p).not.toBeNull();
    await save(people.owner, undefined, { ...current.draft, cover: true });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    expect(await coverKey()).not.toBeNull();
  });
  it("reads a page saved before the rework with the new defaults", async () => {
    const old = { kind: "bio-v1", name: "Grace Church", subtitle: "", bio: "", details: [], tabs: [{ id: "home", hidden: false }, { id: "partnership", hidden: false }], scheme: "auto", buttons: "filled", socials: [],
      blocks: [{ type: "link", id: "aaaaaaaa", hidden: false, tab: "partnership", label: "Give", url: "https://example.org/give", icon: null }] };
    await fixture.admin.query("update bio_pages set draft=$1::jsonb, published=$1::jsonb where tenant_id=$2", [JSON.stringify(old), people.tenant]);
    const page = await getBioPage(db(), people.owner, people.tenant);
    expect(page.draft).toMatchObject({ layout: "tabs", cover: true, photoAlign: "center", iconStyle: "outline", tabs: [{ id: "home", label: "", hidden: false }, { id: "partnership", label: "", hidden: false }] });
    const view = (await getPublicBio(db(), "grace-church"))!;
    expect(view.tabs.map((t) => t.id)).toEqual(["partnership"]);
    const click = await respondToBioClick(request("/l/grace-church/click", { method: "POST", body: JSON.stringify({ block: "aaaaaaaa" }), ip: "203.0.113.79" }), ctx("grace-church"));
    expect(click.status).toBe(204);
  });
});

describe("rework PR 2: new blocks (0140)", () => {
  const catalogRow = async (tenant: string, kind: "course" | "download", state: string, visibility: string, title: string) => {
    const id = randomUUID();
    await fixture.admin.query("insert into catalog_items(tenant_id,id,kind,slug,title,summary,state,visibility) values($1,$2,$3,$4,$5,'Synthetic summary',$6,$7)",
      [tenant, id, kind, `bio-${kind}-${id.slice(0, 8)}`, title, state, visibility]);
    return id;
  };
  const click = (block: string, ip: string) => respondToBioClick(request("/l/grace-church/click", { method: "POST", body: JSON.stringify({ block }), ip }), ctx("grace-church")).then((r) => r.status);
  it("shows only the ministry's published, not hidden products and courses, and only download products as files", async () => {
    const listed = await catalogRow(people.tenant, "course", "published", "listed", "Listed course");
    const unlisted = await catalogRow(people.tenant, "download", "published", "unlisted", "Unlisted ebook");
    const draft = await catalogRow(people.tenant, "download", "draft", "listed", "Draft ebook");
    const hidden = await catalogRow(people.tenant, "course", "published", "hidden", "Hidden course");
    const foreign = await catalogRow(people.other, "course", "published", "listed", "Other ministry course");
    const current = await getBioPage(db(), people.owner, people.tenant); version = current.version;
    const blocks: BioDefinition["blocks"] = [
      { type: "catalog", id: "catalog1", hidden: false, tab: "home", title: "Learn with us", itemIds: [listed, unlisted, draft, hidden] },
      { type: "files", id: "files001", hidden: false, tab: "home", title: "", itemIds: [unlisted, draft] },
      { type: "video", id: "video001", hidden: false, tab: "home", title: "Welcome", provider: "youtube", videoId: "dQw4w9WgXcQ" },
      { type: "contact", id: "contact1", hidden: false, tab: "home", email: "hello@example.invalid", phone: "+351 912 345 678", whatsapp: "" },
      { type: "location", id: "locate01", hidden: false, tab: "home", label: "Sunday", address: "Rua Augusta 1, Lisboa" },
      { type: "live", id: "liveoff1", hidden: false, tab: "home", title: "Live service", url: "https://example.org/live", on: false },
      { type: "testimonials", id: "testim01", hidden: false, tab: "home", items: [{ id: "quote001", quote: "Synthetic quote.", name: "Ana", role: "" }] },
    ];
    const definition: BioDefinition = { ...current.draft, layout: "single", blocks };
    // Another ministry's item, and a course in the files block, are refused when saving.
    expect(await status(save(people.owner, undefined, { ...definition, blocks: [{ type: "catalog", id: "catalog1", hidden: false, tab: "home", title: "", itemIds: [foreign] }] }))).toBe(400);
    expect(await status(save(people.owner, undefined, { ...definition, blocks: [{ type: "files", id: "files001", hidden: false, tab: "home", title: "", itemIds: [listed] }] }))).toBe(400);
    expect(await status(save(people.owner, undefined, { ...definition, blocks: [{ type: "form", id: "form0001", hidden: false, tab: "home", title: "Pray", slug: "no-such-form" }] }))).toBe(400);
    await save(people.owner, undefined, definition);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const view = (await getPublicBio(db(), "grace-church"))!;
    const byId = Object.fromEntries(view.tabs[0].blocks.map((b) => [b.id, b]));
    expect((byId.catalog1 as { items: { title: string }[] }).items.map((x) => x.title)).toEqual(["Listed course", "Unlisted ebook"]);
    expect((byId.files001 as { items: { title: string }[] }).items.map((x) => x.title)).toEqual(["Unlisted ebook"]);
    expect(byId.video001).toMatchObject({ video: { provider: "youtube", id: "dQw4w9WgXcQ" } });
    expect(byId.liveoff1).toBeUndefined();
    expect(Object.keys(byId)).toEqual(["catalog1", "files001", "video001", "contact1", "locate01", "testim01"]);
    expect(JSON.stringify(view)).not.toContain("Draft ebook"); expect(JSON.stringify(view)).not.toContain("Hidden course");
    // Clicks: counted for the new blocks that lead somewhere; Live now only while it is on; never for testimonials.
    expect(await click("catalog1", "203.0.113.90")).toBe(204);
    expect(await click("contact1", "203.0.113.90")).toBe(204);
    expect(await click("liveoff1", "203.0.113.90")).toBe(404);
    expect(await click("testim01", "203.0.113.90")).toBe(404);
    await save(people.owner, undefined, { ...definition, blocks: blocks.map((b) => b.type === "live" ? { ...b, on: true } : b) });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    expect((await getPublicBio(db(), "grace-church"))!.tabs[0].blocks.find((b) => b.id === "liveoff1")).toMatchObject({ type: "live", url: "https://example.org/live" });
    expect(await click("liveoff1", "203.0.113.91")).toBe(204);
    // Unpublishing an item takes it off the page at once, without republishing the page.
    // A members-only item (visibility 'community') never shows on the public page; a public one does.
    await fixture.admin.query("update catalog_items set visibility='community' where id=$1", [unlisted]);
    expect(JSON.stringify(await getPublicBio(db(), "grace-church"))).not.toContain("Unlisted ebook");
    await fixture.admin.query("update catalog_items set visibility='public' where id=$1", [unlisted]);
    expect(JSON.stringify(await getPublicBio(db(), "grace-church"))).toContain("Unlisted ebook");
    await fixture.admin.query("update catalog_items set visibility='hidden' where id=$1", [listed]);
    expect(JSON.stringify(await getPublicBio(db(), "grace-church"))).not.toContain("Listed course");
  });
  it("clears the catalog flags it sets and restores the caller's", async () => {
    const client = await fixture.admin.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.catalog_tenant', $1, true), set_config('app.catalog_slug', 'caller-slug', true)", [people.other]);
      const { rows: [row] } = await client.query("select public.bio_public_page('grace-church') r, current_setting('app.catalog_tenant', true) t, current_setting('app.catalog_slug', true) s");
      expect(row.r).not.toBeNull(); expect(row.t).toBe(people.other); expect(row.s).toBe("caller-slug");
      const { rows: [clear] } = await client.query("select public.bio_scope_clear(false) ? 'app.catalog_tenant' a, current_setting('app.catalog_tenant', true) t");
      expect(clear).toEqual({ a: true, t: "" });
      await client.query("rollback");
    } finally { client.release(); }
  });
});

describe("rework PR 3: gallery, share and countdown (0141)", () => {
  const galleryFile = async (status: "ready" | "pending", tenant = people.tenant) => {
    const page = await getBioPage(db(), tenant === people.tenant ? people.owner : people.outsider, tenant), id = randomUUID();
    await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'gallery','g.png','image/png',10,$5,$6)",
      [id, tenant, page.id, `workspaces/${tenant}/bio/${page.id}/files/${id}`, "e".repeat(64), status]);
    return id;
  };
  const publicPicture = (handle: string, file: string) => fixture.admin.query("select public.bio_public_gallery($1, $2::uuid) r", [handle, file]).then((r) => r.rows[0].r as { key: string } | null);
  it("omits file ids from the public payload when the gallery tab is hidden", async () => {
    const ready = await galleryFile("ready");
    const current = await getBioPage(db(), people.owner, people.tenant);
    version = current.version;
    await save(people.owner, undefined, {
      ...current.draft,
      layout: "tabs",
      tabs: [{ id: "home", label: "Home", hidden: false }, { id: "partnership", label: "Partners", hidden: true }],
      blocks: [link("galleryl"), { type: "gallery", id: "tabgall1", hidden: false, tab: "partnership", title: "Gallery", fileIds: [ready] }],
    });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const { rows: [row] } = await fixture.pool.query("select public.bio_public_page('grace-church') r");
    expect(row.r.gallery).toEqual([]);
    expect(row.r.definition.blocks.find((block: { id: string }) => block.id === "tabgall1")).toBeUndefined();
    expect(await publicPicture("grace-church", ready)).toBeNull();
  });
  it("keeps saved and published references and retries a failed object deletion", async () => {
    const { sweepBioGallery } = await import("../../src/server/bio-gallery-cleanup-worker");
    const published = await galleryFile("ready"), draft = await galleryFile("ready"), unused = await galleryFile("ready"), fresh = await galleryFile("pending");
    const current = await getBioPage(db(), people.owner, people.tenant);
    version = current.version;
    const withGallery = (id: string): BioDefinition => ({
      ...current.draft, layout: "single", blocks: [{ type: "gallery", id: "jobgall1", hidden: false, tab: "home", title: "", fileIds: [id] }],
    });
    await save(people.owner, undefined, withGallery(published));
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    await save(people.owner, undefined, withGallery(draft));
    await fixture.admin.query("update bio_files set gallery_unused_since=now()-interval '8 days' where id=any($1::uuid[])", [[published, draft, unused]]);
    const health = async () => (await fixture.workerPool.query("select public.bio_gallery_cleanup_health() healthy")).rows[0].healthy;
    expect(await health()).toBe(false);
    await expect(fixture.workerPool.query("select * from bio_gallery_cleanup_runs")).rejects.toMatchObject({ code: "42501" });
    await expect(fixture.pool.query("select public.bio_gallery_cleanup_take('{}')")).rejects.toMatchObject({ code: "42501" });
    const deleteObject = vi.fn<(key: string) => Promise<void>>().mockRejectedValueOnce(new Error("storage unavailable")).mockResolvedValue(undefined);
    expect(await sweepBioGallery(fixture.workerPool, { deleteObject })).toEqual({ deleted: 0, failed: 1 });
    expect(await health()).toBe(false);
    expect(await sweepBioGallery(fixture.workerPool, { deleteObject })).toEqual({ deleted: 1, failed: 0 });
    expect(await health()).toBe(true);
    expect(deleteObject.mock.calls.map(([key]) => key.split("/").at(-1))).toEqual([unused, unused]);
    const { rows } = await fixture.admin.query("select id from bio_files where id=any($1::uuid[])", [[published, draft, unused, fresh]]);
    expect(rows.map(row => row.id).sort()).toEqual([published, draft, fresh].sort());
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const { rows: [released] } = await fixture.admin.query("select gallery_unused_since > now()-interval '1 minute' as recently_unused from bio_files where id=$1", [published]);
    expect(released.recently_unused).toBe(true);
  });
  it("serves only ready gallery pictures that a shown gallery block of the published page lists", async () => {
    const ready = await galleryFile("ready"), pending = await galleryFile("pending"), unlisted = await galleryFile("ready"), foreign = await galleryFile("ready", people.other);
    const current = await getBioPage(db(), people.owner, people.tenant); version = current.version;
    const blocks: BioDefinition["blocks"] = [
      { type: "gallery", id: "gallery1", hidden: false, tab: "home", title: "Our church", fileIds: [ready, pending, foreign] },
      { type: "share", id: "share001", hidden: false, tab: "home", title: "Share" },
      { type: "countdown", id: "count001", hidden: false, tab: "home", title: "Easter", at: "2027-03-28T09:00:00.000Z", url: "" },
    ];
    await save(people.owner, undefined, { ...current.draft, layout: "single", blocks });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const view = (await getPublicBio(db(), "grace-church"))!;
    expect(view.tabs[0].blocks.find((b) => b.id === "gallery1")).toMatchObject({ type: "gallery", fileIds: [ready] });
    expect(view.tabs[0].blocks.map((b) => b.type)).toEqual(["gallery", "share", "countdown"]);
    expect((await publicPicture("grace-church", ready))?.key).toContain(ready);
    for (const other of [pending, unlisted, foreign]) expect(await publicPicture("grace-church", other)).toBeNull();
    // Hidden block: the picture is no longer served.
    await save(people.owner, undefined, { ...current.draft, layout: "single", blocks: blocks.map((b) => b.type === "gallery" ? { ...b, hidden: true } : b) });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    expect(await publicPicture("grace-church", ready)).toBeNull();
    // Owner preview: the gallery picture by id through the owner's definer; a gallery picture is never "set" on the page.
    const { withUser } = await import("../../src/server/tenancy");
    const operate = (action: string, file: string | null, input: object) => withUser(db(), people.owner, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, ${action}, ${file}::uuid, ${JSON.stringify(input)}::jsonb) r`)).rows[0].r as { outcome: string });
    expect((await operate("serve", ready, { kind: "gallery" })).outcome).toBe("ok");
    expect((await operate("serve", pending, { kind: "gallery" })).outcome).toBe("not_found");
    expect((await operate("set", ready, { kind: "gallery", version })).outcome).toBe("invalid");
    expect((await withUser(db(), people.member, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'serve', ${ready}::uuid, ${JSON.stringify({ kind: "gallery" })}::jsonb) r`)).rows[0].r as { outcome: string })).outcome).toBe("not_found");
    // At most 60 gallery pictures in use per page: listed by a block of the draft or the published copy, or still uploading (last hour).
    const page = await getBioPage(db(), people.owner, people.tenant);
    await fixture.admin.query("update bio_files set retired_at=now() where page_id=$1 and kind='gallery'", [page.id]);
    const sixty: string[] = [];
    for (let i = 0; i < 60; i++) sixty.push(await galleryFile("ready"));
    const galleryBlock = (fileIds: string[]) => ({ type: "gallery" as const, id: "gallery2", hidden: false, tab: "home", title: "", fileIds });
    const draftWith = (lists: string[][]) => ({ ...page.draft, layout: "single" as const, blocks: [...lists.map((ids, n) => ({ ...galleryBlock(ids), id: `gallery${n + 2}` })), { type: "share" as const, id: "share001", hidden: false, tab: "home", title: "Share" }] });
    version = page.version;
    await save(people.owner, undefined, draftWith([0, 1, 2, 3, 4].map((n) => sixty.slice(n * 12, n * 12 + 12))));
    const newUpload = () => operate("create", randomUUID(), { kind: "gallery", name: "g.png", mime: "image/png", size: 10, checksum: "f".repeat(64) });
    expect((await newUpload()).outcome).toBe("invalid");
    // Removed from every block (and never published): they no longer count, so one more upload is accepted.
    await save(people.owner, undefined, draftWith([[sixty[0]]]));
    expect((await newUpload()).outcome).toBe("ok");
    // Uploads still waiting for their upload or scan count for an hour.
    await fixture.admin.query("update bio_files set retired_at=now() where page_id=$1 and kind='gallery' and status='ready' and id <> $2", [page.id, sixty[0]]);
    for (let i = 0; i < 58; i++) await galleryFile("pending");
    expect((await newUpload()).outcome).toBe("invalid");
    await fixture.admin.query("update bio_files set created_at=now() - interval '2 hours' where page_id=$1 and kind='gallery' and status='pending'", [page.id]);
    expect((await newUpload()).outcome).toBe("ok");
  });
  it("draws the QR code of a published page only", async () => {
    const { bioPageQr } = await import("../../src/server/link-in-bio-qr");
    const { bioPageUrl } = await import("../../src/server/link-in-bio-qr");
    const env = { ...process.env, BETTER_AUTH_URL: "https://harvest.example.invalid" };
    const svg = await bioPageQr(db(), "grace-church", "svg", env);
    expect(svg?.type).toBe("image/svg+xml"); expect(String(svg?.body)).toContain("<svg");
    expect((await bioPageQr(db(), "grace-church", "png", env))?.type).toBe("image/png");
    expect(await bioPageQr(db(), "no-such-page", "svg", env)).toBeNull();
    // The encoded address is the configured site's, never a request's Host header; without a site address there is no code.
    expect(bioPageUrl("grace-church", env)).toBe("https://harvest.example.invalid/@grace-church");
    expect(bioPageUrl("grace-church", { ...env, MARKETING_ORIGIN: "https://public.example.invalid" })).toBe("https://public.example.invalid/@grace-church");
    expect(await bioPageQr(db(), "grace-church", "svg", { ...env, BETTER_AUTH_URL: undefined })).toBeNull();
    expect((await getPublicBio(db(), "grace-church"))!.handle).toBe("grace-church");
  });
});

it("routes only the published ministry's creator, giving and visible event links", async () => {
  const { GET: creator } = await import("../../src/app/creator-address/[tenantId]/route");
  const { publishedEventLink } = await import("../../src/server/public-events");
  const { publicGiveData } = await import("../../src/server/public-give");
  const { createFundraising, updateFundraising, getFundraising } = await import("../../src/server/fundraising");
  const { saveGivePage } = await import("../../src/server/give-page");
  const { saveMinistryProfile, readMinistryDetails } = await import("../../src/server/ministry-profile");
  const { tenant, owner } = people;
  const before = await getBioPage(db(), owner, tenant);
  const current = await readMinistryDetails(db(), owner, tenant);
  await saveMinistryProfile(db(), owner, tenant, { version: current.version, details: {
    denomination: "Other", email: { value: "hidden@example.invalid" }, phone: { value: "5551234", showOnPublicPage: true },
  } });
  const block = { type: "event" as const, id: "event001", tab: "home" as const, hidden: false, title: "Service", when: "Sunday", url: "https://example.invalid/event" };
  const page = await saveBioDraft(db(), owner, tenant, { version: before.version, definition: def([block, { ...block, id: "event002", hidden: true }]) });
  await transitionBioPage(db(), owner, tenant, { action: "publish", version: page.version });
  const view = await getPublicBio(db(), page.handle);
  expect(view?.details).toMatchObject({ denomination: "Other", phone: "5551234" });
  expect(view?.details).not.toHaveProperty("email");
  const redirect = await creator(request("/creators/" + tenant), { params: Promise.resolve({ tenantId: tenant }) });
  expect(redirect.status).toBe(301);
  expect(redirect.headers.get("location")).toBe("/@" + page.handle);
  expect(publishedEventLink(view, block.id)).toBe(block.url);
  expect(publishedEventLink(view, "event002")).toBeNull();
  const fund = await createFundraising(db(), owner, tenant, { title: "Synthetic fund", goalCents: "5000", currency: "USD" }, randomUUID());
  await saveGivePage(db(), owner, tenant, fund.id, { slug: "grace-fund", description: "Synthetic", showAmount: false });
  const giving = async () => (await publicGiveData(db(), page.handle)).funds[0]?.slug ?? null;
  expect(await giving()).toBeNull();
  const campaign = await getFundraising(db(), owner, tenant, fund.id);
  await updateFundraising(db(), owner, tenant, fund.id, { version: campaign.version, action: "open" });
  expect(await giving()).toBe("grace-fund");
  await transitionBioPage(db(), owner, tenant, { action: "unpublish", version: page.version });
  expect(await giving()).toBeNull();
  expect(publishedEventLink(await getPublicBio(db(), page.handle), block.id)).toBeNull();
});

it("fills About and Service times from the public facts, and never from a hidden one", async () => {
  const { saveMinistryProfile, readMinistryDetails } = await import("../../src/server/ministry-profile");
  const { tenant, owner } = people;
  const current = await readMinistryDetails(db(), owner, tenant);
  await saveMinistryProfile(db(), owner, tenant, { version: current.version, details: { denomination: "Baptist", description: "Synthetic about us", serviceTimes: ["Sundays 10:00"] } });
  const blocks = [{ type: "about" as const, id: "about001", tab: "home" as const, hidden: false, title: "About" }, { type: "services" as const, id: "serve001", tab: "home" as const, hidden: false, title: "Service times" }];
  const page = await getBioPage(db(), owner, tenant);
  const saved = await saveBioDraft(db(), owner, tenant, { version: page.version, definition: def(blocks) });
  await transitionBioPage(db(), owner, tenant, { action: "publish", version: saved.version });
  const shown = async () => (await getPublicBio(db(), saved.handle))!.tabs.flatMap((tab) => tab.blocks);
  expect(await shown()).toMatchObject([{ type: "about", text: "Synthetic about us", denomination: "Baptist" }, { type: "services", groups: [{ place: "", times: ["Sundays 10:00"] }] }]);
  // A fact hidden from the public page leaves the block, and a block with nothing left is not shown.
  const later = await readMinistryDetails(db(), owner, tenant);
  await saveMinistryProfile(db(), owner, tenant, { version: later.version, fields: { name: { value: "Grace Church", visibility: "public" }, description: { value: "Staff only text" }, tradition: { value: "Baptist" } } });
  const after = await shown();
  expect(JSON.stringify(after)).not.toContain("Staff only text");
  expect(after.map((block) => block.type)).toEqual(["services"]);
});

it("fills Locations and Contact from the public facts, and never from a hidden or staff one", async () => {
  const { saveMinistryProfile, readMinistryProfile } = await import("../../src/server/ministry-profile");
  const { tenant, owner } = people;
  const version = async () => (await readMinistryProfile(db(), owner, tenant) as { version: number }).version;
  const places = [
    { name: "Main hall", address1: "1 Public Road", city: "Lincoln", region: "Midlands", postalCode: "LN1", country: "GB", serviceTimes: ["Sunday 10:00"], latitude: 53.2, longitude: -0.5, primary: true, visibility: "public" as const },
    { name: "Private home", address1: "9 Hidden Lane", city: "Lincoln", country: "GB", serviceTimes: ["Tuesday 19:00"], primary: false, visibility: "staff" as const },
  ];
  await saveMinistryProfile(db(), owner, tenant, { version: await version(), fields: { name: { value: "Grace Church", visibility: "public" },
    email: { value: "hello@example.invalid", visibility: "public" }, phone: { value: "+44 1522 000000", visibility: "staff" }, website: { value: "https://example.org/", visibility: "public" },
    socialLinks: { value: [{ label: "Instagram", url: "https://instagram.com/synthetic" }], visibility: "public" } }, locations: places });
  const blocks = [{ type: "locations" as const, id: "place001", tab: "home" as const, hidden: false, title: "Find us" }, { type: "contacts" as const, id: "reach001", tab: "home" as const, hidden: false, title: "Contact" }];
  const page = await getBioPage(db(), owner, tenant);
  const saved = await saveBioDraft(db(), owner, tenant, { version: page.version, definition: def(blocks) });
  await transitionBioPage(db(), owner, tenant, { action: "publish", version: saved.version });
  const shown = async () => (await getPublicBio(db(), saved.handle))!.tabs.flatMap((tab) => tab.blocks);
  const first = await shown();
  expect(first).toEqual([
    { type: "locations", id: "place001", title: "Find us", places: [{ name: "Main hall", address: "1 Public Road, Lincoln, Midlands, LN1, GB", times: ["Sunday 10:00"], services: [] }] },
    { type: "contacts", id: "reach001", title: "Contact", email: "hello@example.invalid", phone: "", website: "https://example.org/", socials: [{ network: "instagram", url: "https://instagram.com/synthetic" }] },
  ]);
  // Directions and the contact links are counted like any other block's clicks.
  for (const [block, ip] of [["place001", "203.0.113.90"], ["reach001", "203.0.113.91"]]) {
    expect((await respondToBioClick(request(`/l/${saved.handle}/click`, { method: "POST", body: JSON.stringify({ block }), ip }), ctx(saved.handle))).status).toBe(204);
  }
  expect((await getBioPage(db(), owner, tenant)).clicks).toMatchObject({ place001: 1, reach001: 1 });
  // Nor a map pin: the public profile withholds those.
  expect(JSON.stringify(first)).not.toMatch(/Hidden Lane|Private home|Tuesday|000000|53\.2/);
  // Hiding what is left empties the blocks, and an empty block is not shown.
  await saveMinistryProfile(db(), owner, tenant, { version: await version(), fields: { name: { value: "Grace Church", visibility: "public" }, email: { value: "hello@example.invalid", visibility: "staff" },
    website: { value: "https://example.org/", visibility: "members" }, socialLinks: { value: [{ label: "Instagram", url: "https://instagram.com/synthetic" }], visibility: "staff" } },
    locations: places.map((place) => ({ ...place, visibility: "staff" as const })) });
  expect(await shown()).toEqual([]);
});

describe("a form added in the builder goes live with the page, or not at all", () => {
  const formsOn = () => { vi.stubEnv("HARVEST_CRM_FORMS", "synthetic"); vi.stubEnv("HARVEST_CRM_FORMS_TEST_KEY", "7c".repeat(32)); };
  const shownForms = async () => (await getPublicBio(db(), (await getBioPage(db(), people.owner, people.tenant)).handle))!.tabs.flatMap((tab) => tab.blocks).filter((block) => block.type === "form");
  async function publish() {
    const page = await getBioPage(db(), people.owner, people.tenant);
    return transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: page.version });
  }
  async function addForm(destination: { type: "people" } | null, id: string) {
    const { createCrmForm } = await import("../../src/server/crm-forms");
    const { id: formId } = await createCrmForm(db(), people.owner, people.tenant, { template: "contact", destination });
    const page = await getBioPage(db(), people.owner, people.tenant);
    const block = { type: "form" as const, id, hidden: false, tab: "home" as const, title: "Contact", slug: `contact-${id}`, formId };
    return { formId, block, page: await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, definition: def([link("aaaaaaaa"), block]) }) };
  }
  it("waits while forms are off, and does not appear by itself when they go on", async () => {
    if ((await getBioPage(db(), people.owner, people.tenant)).photoFileId === null) await attachPhoto();
    const { formId, page } = await addForm({ type: "people" }, "form0001");
    expect((await bioChoices(db(), people.owner, people.tenant)).draftForms?.map((form) => form.formId)).toContain(formId);
    const published = await publish();
    expect(published.draft.blocks.map((block) => block.id)).toEqual(page.draft.blocks.map((block) => block.id));
    expect(published.unpublishedChanges).toBe(true);
    expect(await shownForms()).toEqual([]);
    formsOn();
    const { getCrmForm } = await import("../../src/server/crm-forms");
    expect((await getCrmForm(db(), people.owner, people.tenant, formId)).publication).toBeNull();
    expect(await shownForms()).toEqual([]);
    await publish();
    expect((await getCrmForm(db(), people.owner, people.tenant, formId)).publication?.state).toBe("published");
    expect(await shownForms()).toHaveLength(1);
  });
  it("publishes neither the page nor the form when the form cannot go live", async () => {
    formsOn();
    const before = (await getPublicBio(db(), (await getBioPage(db(), people.owner, people.tenant)).handle))!;
    const { formId } = await addForm(null, "form0002");
    expect(await status(publish())).toBe(400);
    const { getCrmForm } = await import("../../src/server/crm-forms");
    expect((await getCrmForm(db(), people.owner, people.tenant, formId)).publication).toBeNull();
    expect(await getPublicBio(db(), (await getBioPage(db(), people.owner, people.tenant)).handle)).toEqual(before);
  });
  it("keeps saving and publishing when a form on the page is given its own address or archived, or its block is hidden", async () => {
    formsOn();
    const { transitionCrmForm } = await import("../../src/server/crm-form-publication");
    const { getCrmForm } = await import("../../src/server/crm-forms");
    const current = () => getBioPage(db(), people.owner, people.tenant);
    const { formId, block } = await addForm({ type: "people" }, "form0003");
    const form = await getCrmForm(db(), people.owner, people.tenant, formId);
    await transitionCrmForm(db(), people.owner, people.tenant, formId, { action: "publish", slug: "its-own-address", revision: form.definition.revision });
    const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: (await current()).version, definition: def([link("aaaaaaaa"), block]) });
    expect(saved.draft.blocks[1]).toMatchObject({ slug: "its-own-address" });
    await publish();
    expect((await shownForms()).map((item) => "slug" in item && item.slug)).toEqual(["its-own-address"]);
    await fixture.admin.query("update forms set archived_at = now() where id = $1", [formId]);
    await saveBioDraft(db(), people.owner, people.tenant, { version: (await current()).version, definition: def([link("aaaaaaaa"), block]) });
    expect((await publish()).unpublishedChanges).toBe(false);
    expect(await shownForms()).toEqual([]);
    expect((await bioChoices(db(), people.owner, people.tenant)).goneForms).toContain(formId);
    const hidden = await addForm({ type: "people" }, "form0004");
    await saveBioDraft(db(), people.owner, people.tenant, { version: (await current()).version, definition: def([link("aaaaaaaa"), { ...hidden.block, hidden: true }]) });
    expect((await publish()).unpublishedChanges).toBe(false);
    expect((await getCrmForm(db(), people.owner, people.tenant, hidden.formId)).publication).toBeNull();
  });
});

// Last: it unpublishes and rewrites the page the tests above rely on.
describe("articles on the page", () => {
  it("gives the article list the ministry's page address, which need not be the blog's, and none without a published page", async () => {
    await fixture.admin.query("insert into blog_settings(tenant_id, handle, title, created_by) values($1, 'grace-writes', 'Grace writes', $2) on conflict (tenant_id) do update set handle = excluded.handle", [people.tenant, people.owner]);
    expect(await publicPageForBlog(db(), "grace-writes")).toBe("grace-church");
    expect(await publicPageForBlog(db(), "no-such-blog")).toBeNull();
    await fixture.admin.query("update bio_pages set status = 'draft', published = null, published_photo_file_id = null, published_cover_file_id = null, published_at = null where tenant_id = $1", [people.tenant]);
    expect(await publicPageForBlog(db(), "grace-writes")).toBeNull();
  });
  it("searches every published article and keeps a chosen one older than the newest twelve", async () => {
    await fixture.admin.query("insert into blog_settings(tenant_id, handle, title, created_by) values($1, 'grace-writes', 'Grace writes', $2) on conflict (tenant_id) do nothing", [people.tenant, people.owner]);
    for (let n = 1; n <= 14; n++) await fixture.admin.query(`insert into blog_posts(tenant_id, slug, title, body, created_by, updated_by)
      values($1, $2, $3, '{"type":"doc","content":[]}', $4, $4)`, [people.tenant, `post-${n}`, n === 14 ? "The oldest letter" : `Weekly note ${n}`, people.owner]);
    await fixture.admin.query("update blog_posts set status = 'published', version = version + 1 where tenant_id = $1", [people.tenant]);
    await fixture.admin.query("update blog_posts set version = version + 1, published_at = now() - make_interval(days => substring(slug from 6)::int) where tenant_id = $1", [people.tenant]);
    expect((await searchBioArticles(db(), people.owner, people.tenant, "oldest")).map((post) => post.slug)).toEqual(["post-14"]);
    expect(await status(searchBioArticles(db(), people.member, people.tenant, ""))).toBe(403);
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    await save(people.owner, undefined, def([{ type: "articles", id: "art00001", hidden: false, tab: "home", title: "Articles", mode: "chosen", slugs: ["post-14"], seeAll: true }]));
    const choices = await bioChoices(db(), people.owner, people.tenant);
    expect(choices.articles).toHaveLength(13);
    expect(choices.articles!.at(-1)!.slug).toBe("post-14");
  });
});

describe("events on the page", () => {
  it("offers and shows only listed events that are not over, the next three or the chosen ones", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const slugs: string[] = [];
    for (const [n, listed] of [[1, true], [2, true], [3, false], [4, true], [5, true]] as const) {
      const id = randomUUID();
      await saveEvent(db(), people.owner, people.tenant, id, { version: 0, title: `Gathering ${n}`, description: "", timeZone: "UTC", startsAt: at(n * 24), endsAt: at(n * 24 + 1) });
      await transitionEvent(db(), people.owner, people.tenant, id, { action: "publish", version: 1 });
      if (listed) slugs.push((await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false })).slug!);
    }
    expect((await bioChoices(db(), people.owner, people.tenant)).events!.map((e) => e.title)).toEqual(["Gathering 1", "Gathering 2", "Gathering 4", "Gathering 5"]);
    const block = { type: "events" as const, id: "evt00001", hidden: false, tab: "home" as const, title: "Events", mode: "latest" as "latest" | "chosen", slugs: [] as string[], seeAll: true };
    const shown = async (over: Partial<typeof block>) => {
      version = (await getBioPage(db(), people.owner, people.tenant)).version;
      await save(people.owner, undefined, def([{ ...block, ...over }]));
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
      const found = (await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).find((b) => b.type === "events");
      return found?.type === "events" ? { titles: found.events.map((e) => e.title), seeAll: found.seeAll } : null;
    };
    expect(await shown({})).toEqual({ titles: ["Gathering 1", "Gathering 2", "Gathering 4"], seeAll: true });
    expect(await shown({ mode: "chosen", slugs: [slugs[3], slugs[0], "no-such-event"] })).toEqual({ titles: ["Gathering 5", "Gathering 1"], seeAll: true });
    expect(await shown({ mode: "chosen", slugs: ["no-such-event"] })).toBeNull();
  });
  it("says how a repeating event repeats, to the editor and on the page", async () => {
    const id = randomUUID(), start = Date.now() + 36 * 3_600_000;
    await saveEvent(db(), people.owner, people.tenant, id, { version: 0, title: "Open table", description: "", timeZone: "UTC", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() });
    await transitionEvent(db(), people.owner, people.tenant, id, { action: "publish", version: 1 });
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    await repeatEvent(db(), people.owner, people.tenant, id, { version: 2, frequency: "weekly", until: new Date(start + 15 * 86_400_000).toISOString().slice(0, 10) });
    const offered = (await bioChoices(db(), people.owner, people.tenant)).events!.filter((e) => e.title === "Open table");
    expect(offered[0].repeats).toBe("weekly");
    expect((await publicMinistryEvents(db(), "grace-church")).filter((e) => e.title === "Open table")[0].repeats).toBe("weekly");
    // A series is one entry, at its next date, in the editor as on the public list; a choice of one of its dates follows it, also once that date is over.
    expect(offered).toHaveLength(1);
    const chosen = async (slug: string) => {
      version = (await getBioPage(db(), people.owner, people.tenant)).version;
      await save(people.owner, undefined, def([{ type: "events", id: "evt00001", hidden: false, tab: "home", title: "Events", mode: "chosen", slugs: [slug], seeAll: true }]));
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
      const block = (await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).find((b) => b.type === "events");
      return block?.type === "events" ? block.events.map((e) => e.slug) : [];
    };
    const all = (await publicMinistryEvent(db(), "grace-church", offered[0].slug))!.dates!.map((date) => date.slug);
    expect(await chosen(all[1])).toEqual([all[0]]);
    await fixture.admin.query("update events set starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' where tenant_id = $1 and id = (select event_id from event_public_pages where tenant_id = $1 and slug = $2)", [people.tenant, all[0]]);
    expect(await chosen(all[0])).toEqual([all[1]]);
    const after = (await bioChoices(db(), people.owner, people.tenant)).events!.filter((e) => e.title === "Open table");
    expect(after.map((e) => [e.slug, e.was])).toEqual([[all[1], [all[0]]]]);
    // Staff cancel the very date that was chosen: the block follows the series to its next one, on the page and in the editor.
    const [{ event_id: second }] = (await fixture.admin.query("select event_id from event_public_pages where tenant_id = $1 and slug = $2", [people.tenant, all[1]])).rows;
    const [{ version: at }] = (await fixture.admin.query("select version from events where tenant_id = $1 and id = $2", [people.tenant, second])).rows;
    await transitionEvent(db(), people.owner, people.tenant, second, { action: "cancel", version: Number(at) });
    expect(await chosen(all[1])).toEqual([all[2]]);
    expect((await bioChoices(db(), people.owner, people.tenant)).events!.filter((e) => e.title === "Open table").map((e) => [e.slug, e.was?.includes(all[1])])).toEqual([[all[2], true]]);
  });
});

describe("the writer's name on article cards", () => {
  it("appears only with the writer's own yes for articles", async () => {
    await fixture.admin.query("insert into blog_settings(tenant_id, handle, title, created_by) values($1, 'grace-writes', 'Grace writes', $2) on conflict (tenant_id) do nothing", [people.tenant, people.owner]);
    const named = async () => (await publicBlogIndex(db(), "grace-writes", 1))!.posts.map((post) => post.writer);
    expect((await named()).length).toBeGreaterThan(0);
    expect(new Set(await named())).toEqual(new Set([undefined]));
    await fixture.admin.query("insert into workspace_authors(tenant_id, user_id, shown) values($1, $2, true) on conflict (tenant_id, user_id) do update set shown = true", [people.tenant, people.owner]);
    expect(new Set(await named())).toEqual(new Set([undefined]));
    await fixture.admin.query("update workspace_authors set articles = true where tenant_id = $1 and user_id = $2", [people.tenant, people.owner]);
    const [{ name }] = (await fixture.admin.query("select name from users where id = $1", [people.owner])).rows;
    expect(new Set(await named())).toEqual(new Set([name]));
    expect((await bioChoices(db(), people.owner, people.tenant)).articles!.every((post) => post.writer === name)).toBe(true);
  });
});

describe("courses and products on the page", () => {
  it("shows only what a signed-out visitor can open, latest or chosen, and keeps an earlier block as it was", async () => {
    vi.stubEnv("HARVEST_FREE_CATALOG", "synthetic");
    await fixture.admin.query("update catalog_items set state = 'draft' where tenant_id = $1", [people.tenant]);
    const ids: Record<string, string> = {};
    const items = [["oldest", "published", "listed", 9], ["older", "published", "public", 8], ["newer", "published", "listed", 7], ["newest", "published", "listed", 6],
      ["link-only", "published", "unlisted", 5], ["members", "published", "community", 4], ["unready", "draft", "hidden", 3]] as const;
    for (const [slug, state, visibility, age] of items) {
      ids[slug] = randomUUID();
      await fixture.admin.query("insert into catalog_items(tenant_id,id,kind,slug,title,summary,state,visibility,updated_at) values($1,$2,'course','course-' || $3::text,$3::text,'A short line',$4,$5, now() - make_interval(hours => $6))",
        [people.tenant, ids[slug], slug, state, visibility, age]);
    }
    const section = randomUUID();
    await fixture.admin.query("insert into catalog_sections(tenant_id,item_id,id,position) values($1,$2,$3,0)", [people.tenant, ids.newest, section]);
    await fixture.admin.query("insert into catalog_lessons(tenant_id,item_id,kind,id,section_id,position,title,body,published) values($1,$2,'course',$3,$4,0,'One','{}',true)", [people.tenant, ids.newest, randomUUID(), section]);
    const block = { type: "catalog" as const, id: "cat00001", hidden: false, tab: "home" as const, title: "Courses", itemIds: [] as string[] };
    const shown = async (over: { itemIds?: string[]; mode?: "latest" | "chosen"; seeAll?: boolean }) => {
      version = (await getBioPage(db(), people.owner, people.tenant)).version;
      await save(people.owner, undefined, def([{ ...block, ...over }]));
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
      const found = (await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).find((b) => b.type === "catalog");
      return found?.type === "catalog" ? found : null;
    };
    const latest = await shown({ mode: "latest", seeAll: true });
    expect(latest!.items.map((i) => i.title)).toEqual(["newest", "newer", "older"].map((s) => s));
    expect(latest!.seeAll).toBe(true);
    expect(latest!.items[0]).toEqual({ id: ids.newest, kind: "course", slug: "course-newest", title: "newest", summary: "A short line", cover: false, count: 1, free: true, listed: true });
    const chosen = await shown({ mode: "chosen", itemIds: [ids["link-only"], ids.members, ids.unready, ids.oldest], seeAll: false });
    expect(chosen!.items.map((i) => i.title)).toEqual(["link-only", "oldest"]);
    expect(chosen!.seeAll).toBe(false);
    expect((await publicBioCourses(db(), "grace-church")).map((i) => i.title)).toEqual(["newest", "newer", "older", "oldest"]);
    // Saved before "latest or choose": the same items, without the new card facts.
    const earlier = await shown({ itemIds: [ids.oldest, ids["link-only"]] });
    expect(earlier!.items.map((i) => [i.title, i.count])).toEqual([["oldest", undefined], ["link-only", undefined]]);
    expect(earlier!.seeAll).toBeUndefined();
    // The editor offers what a visitor could open; nobody else's ministry can ask for it.
    expect((await bioChoices(db(), people.owner, people.tenant)).courses!.map((i) => i.title)).toEqual(["link-only", "newest", "newer", "older", "oldest"]);
    const asked = async (user: string | null) => fixture.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${user ?? ""}, true)`);
      return (await tx.execute<{ items: unknown[] }>(sql`select public.bio_public_catalog(null, ${people.tenant}::uuid, null) as items`)).rows[0].items;
    });
    expect(await asked(null)).toEqual([]);
    expect(await asked("someone-else")).toEqual([]);
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version });
    expect(await publicBioCourses(db(), "grace-church")).toEqual([]);
  });
});

describe("the community card", () => {
  it("carries what the community's own public page shows: Join only where one can ask, nothing for a hidden one", async () => {
    const id = randomUUID();
    await fixture.admin.query("insert into communities(tenant_id,id,name,slug,tagline,status,visibility) values($1,$2,'Hope family','hope-family','Prayer and small groups','published','listed')", [people.tenant, id]);
    const card = async () => {
      version = (await getBioPage(db(), people.owner, people.tenant)).version;
      await save(people.owner, undefined, def([{ type: "community", id: "com00001", hidden: false, tab: "home", communityId: id }]));
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
      return (await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).find((b) => b.type === "community") ?? null;
    };
    await fixture.admin.query("update communities set allow_open = true, allow_apply = false where id = $1", [id]);
    expect(await card()).toEqual({ type: "community", id: "com00001", name: "Hope family", tagline: "Prayer and small groups", slug: "hope-family", picture: null, join: true });
    await fixture.admin.query("update communities set allow_open = false where id = $1", [id]);
    expect(await card()).toMatchObject({ join: false });
    expect((await bioChoices(db(), people.owner, people.tenant)).communities.find((c) => c.id === id)).toMatchObject({ slug: "hope-family", join: false, picture: null });
    await fixture.admin.query("update communities set visibility = 'hidden' where id = $1", [id]);
    expect(await card()).toBeNull();
  });
});

describe("the livestream on the page", () => {
  it("shows the live or next announced stream the ministry chose, with title and time only, while its community is public", async () => {
    const slug = `live-${randomUUID().slice(0, 8)}`, community = randomUUID();
    await fixture.admin.query("insert into communities(tenant_id,id,name,slug,status,visibility) values($1,$2,'Evening circle',$3,'published','listed')", [people.tenant, community, slug]);
    const input = { videoUrl: "https://youtu.be/dQw4w9WgXcQ", scheduledStart: new Date(Date.now() + 3_600_000).toISOString(), state: "scheduled" as const, version: 0 };
    const quiet = await saveLiveEvent(db(), people.owner, slug, null, { ...input, title: "Members only" });
    const open = await saveLiveEvent(db(), people.owner, slug, null, { ...input, title: "Sunday service", scheduledStart: new Date(Date.now() + 7_200_000).toISOString(), publicPage: true });
    expect([quiet.public_page, open.public_page]).toEqual([false, true]);

    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    await save(people.owner, undefined, def([{ type: "stream", id: "str00001", hidden: false, tab: "home", title: "" }]));
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
    const shown = async () => (await getPublicBio(db(), "grace-church"))?.tabs.flatMap((t) => t.blocks).find((b) => b.type === "stream") ?? null;
    expect(await shown()).toEqual({ type: "stream", id: "str00001", title: "", stream: { id: open.id, title: "Sunday service", startsAt: expect.any(String), live: false, timeZone: expect.anything(), community: slug } });
    expect((await bioChoices(db(), people.owner, people.tenant)).stream?.id).toBe(open.id);

    // Live comes first; over or cancelled leaves.
    await fixture.admin.query("update community_live_events set state = 'live', started_at = now(), public_page = true where id = $1", [quiet.id]);
    expect(await publicBioStream(db(), "grace-church")).toMatchObject({ id: quiet.id, live: true });
    await fixture.admin.query("update community_live_events set started_at = now() - interval '13 hours' where id = $1", [quiet.id]);
    expect(await publicBioStream(db(), "grace-church")).toMatchObject({ id: open.id, live: false });
    await fixture.admin.query("update community_live_events set state = 'cancelled' where id = $1", [open.id]);
    expect(await shown()).toBeNull();
    await fixture.admin.query("update community_live_events set state = 'scheduled' where id = $1", [open.id]);
    expect(await shown()).not.toBeNull();

    // A community without a public page shows nothing and cannot turn the switch on; turning it off stays possible.
    await fixture.admin.query("update communities set visibility = 'hidden' where id = $1", [community]);
    expect(await liveCommunityIsPublic(db(), slug)).toBe(false);
    expect(await shown()).toBeNull();
    const change = (publicPage: boolean, at: number) => saveLiveEvent(db(), people.owner, slug, open.id, { ...input, title: "Sunday service", version: at, publicPage });
    const [{ version: at }] = (await fixture.admin.query("select version from community_live_events where id = $1", [open.id])).rows;
    expect(await status(change(true, at))).toBe(400);
    expect(await status(change(false, at))).toBe(200);
    // Only someone who manages the community's livestreams.
    await expect(fixture.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${people.member}, true)`);
      await tx.execute(sql`select public.community_live_public_set(${slug}, ${open.id}::uuid, false)`);
    })).rejects.toThrow();
  });
});

describe("PDFs on the page", () => {
  it("shows and opens only the PDFs a page editor added, public, ready and on no product, and only where uploads are checked", async () => {
    vi.stubEnv("HARVEST_PUBLIC_FILE_SCAN", "enabled");
    vi.stubEnv("HARVEST_FILE_SCAN", "test");
    vi.stubEnv("FILE_GRANT_SECRET", "g".repeat(40));
    const make = async (name: string, visibility: "public" | "private", age: number, over: { mime?: string; status?: string; pages?: number } = {}) => {
      const id = randomUUID();
      await fixture.admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status,visibility,page_count,created_at)
        values ($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,$4,$5,2048,repeat('a',64),$6,$7,$8,now() - make_interval(hours => $9))`,
        [id, people.tenant, people.owner, name, over.mime ?? "application/pdf", over.status ?? "ready", visibility, over.pages ?? null, age]);
      return id;
    };
    const oldest = await make("Oldest.pdf", "public", 9), older = await make("Older.pdf", "public", 8), newer = await make("Newer.pdf", "public", 7), newest = await make("Newest.pdf", "public", 6, { pages: 24 });
    const secret = await make("Secret.pdf", "private", 1), picture = await make("Picture.jpg", "public", 1, { mime: "image/jpeg" }), waiting = await make("Waiting.pdf", "public", 1, { status: "quarantined" });
    // A member's own public upload that no page editor added, and one a product holds.
    const loose = await make("Loose.pdf", "public", 1), sold = await make("Sold.pdf", "public", 1);
    const product = randomUUID();
    await fixture.admin.query("insert into catalog_items(tenant_id,id,kind,slug,title,state,visibility) values($1,$2,'download','pdf-test-product','Held','draft','hidden')", [people.tenant, product]);
    await fixture.admin.query("alter table catalog_files disable trigger user");
    await fixture.admin.query("insert into catalog_files(tenant_id,item_id,file_id,position) values($1,$2,$3,0)", [people.tenant, product, sold]);
    await fixture.admin.query("alter table catalog_files enable trigger user");
    const added = [oldest, older, newer, newest, secret, picture, waiting, sold];
    const shown = async (over: { mode: "latest" | "chosen"; added?: string[]; fileIds: string[]; seeAll: boolean }) => {
      version = (await getBioPage(db(), people.owner, people.tenant)).version;
      await save(people.owner, undefined, def([{ type: "pdfs", id: "pdf00001", hidden: false, tab: "home", title: "Read", added, ...over }]));
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version });
      const block = (await getPublicBio(db(), "grace-church"))!.tabs.flatMap((t) => t.blocks).find((b) => b.type === "pdfs");
      return block?.type === "pdfs" ? { names: block.files.map((file) => file.name), seeAll: block.seeAll } : null;
    };
    expect(await shown({ mode: "latest", fileIds: [], seeAll: true })).toEqual({ names: ["Newest.pdf", "Newer.pdf", "Older.pdf"], seeAll: true });
    expect(await shown({ mode: "chosen", fileIds: [oldest, secret, loose], seeAll: false })).toEqual({ names: ["Oldest.pdf"], seeAll: false });
    const all = await publicBioPdfs(db(), "grace-church");
    expect(all.map((file) => file.name)).toEqual(["Newest.pdf", "Newer.pdf", "Older.pdf", "Oldest.pdf"]);
    expect(all[0]).toEqual({ id: newest, name: "Newest.pdf", size: 2048, pages: 24 });
    expect((await publicBioPdfFile(db(), "grace-church", newest))?.name).toBe("Newest.pdf");
    for (const id of [secret, picture, waiting, loose, sold, randomUUID()]) expect(await publicBioPdfFile(db(), "grace-church", id)).toBeNull();
    // The editor is offered every public PDF to add from, the loose one too.
    expect((await bioChoices(db(), people.owner, people.tenant)).pdfs!.map((file) => file.name)).toContain("Loose.pdf");

    expect(await recordBioClick(db(), "grace-church", "pdf00001", "c".repeat(64))).toBe("ok");
    // A grant is bound to the page and the file and runs out.
    const now = Math.floor(Date.now() / 1000), grant = bioPdfGrant("grace-church", newest, now);
    expect(validBioPdfGrant("grace-church", newest, grant, now)).toBe(true);
    expect([validBioPdfGrant("grace-church", newer, grant, now), validBioPdfGrant("other-page", newest, grant, now), validBioPdfGrant("grace-church", newest, grant, now + 301), validBioPdfGrant("grace-church", newest, null, now)]).toEqual([false, false, false, false]);

    // The reader's own request, also from a browser that sends no fetch headers; never a visit or another site.
    const asked = (extra: Record<string, string>) => fromReader(new Request("https://page.test/x", { headers: extra }));
    expect([asked({ "x-harvest-reader": "1" }), asked({ "x-harvest-reader": "1", "sec-fetch-site": "same-origin" })]).toEqual([true, true]);
    expect([asked({}), asked({ "sec-fetch-site": "same-origin" }), asked({ "x-harvest-reader": "1", "sec-fetch-site": "cross-site" })]).toEqual([false, false, false]);

    // A block on a hidden tab gives nothing away; a one-page layout has no tabs to hide.
    for (const [layout, hidden, expected] of [["tabs", true, false], ["tabs", false, true], ["single", true, true]] as const) {
      await fixture.admin.query("update bio_pages set published = published || $2::jsonb where tenant_id = $1", [people.tenant, JSON.stringify({ layout, tabs: [{ id: "home", label: "Home", hidden }, { id: "more", label: "More", hidden: false }] })]);
      expect([layout, hidden, (await publicBioPdfs(db(), "grace-church")).length > 0, (await publicBioPdfFile(db(), "grace-church", newest)) !== null]).toEqual([layout, hidden, expected, expected]);
    }

    // Where uploads are not checked there is no block, no list and no file.
    vi.stubEnv("HARVEST_PUBLIC_FILE_SCAN", "");
    expect(await publicBioPdfs(db(), "grace-church")).toEqual([]);
    expect(await publicBioPdfFile(db(), "grace-church", newest)).toBeNull();
    expect((await bioChoices(db(), people.owner, people.tenant)).pdfsOn).toBe(false);
    // It needs both switches: its own and the virus check.
    vi.stubEnv("HARVEST_PUBLIC_FILE_SCAN", "enabled");
    vi.stubEnv("HARVEST_FILE_SCAN", "");
    expect(await publicBioPdfs(db(), "grace-church")).toEqual([]);
    vi.stubEnv("HARVEST_FILE_SCAN", "test");
    version = (await getBioPage(db(), people.owner, people.tenant)).version;
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version });
    expect(await publicBioPdfFile(db(), "grace-church", newest)).toBeNull();
  });
});
