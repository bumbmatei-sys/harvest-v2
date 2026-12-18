import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { getEventPublicPage, publicMinistryEvent, publicMinistryEvents, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { createCommunity } from "../../src/server/communities";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const handle = "open-fields-test";
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
async function event(title: string, over: Record<string, unknown> = {}, publish = true, owner = people.owner, tenant = people.tenant) {
  const id = randomUUID();
  await saveEvent(db(), owner, tenant, id, { version: 0, title, description: "Worship and lunch.", timeZone: "America/New_York", startsAt: when(600), endsAt: when(700),
    capacity: 40, joinUrl: null, location: "12 Main Street, Orlando", ...over });
  if (publish) await transitionEvent(db(), owner, tenant, id, { action: "publish", version: 1 });
  return id;
}

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "pubev");
  // A published link in bio page with a photo, as the editor produces it.
  const page = await getBioPage(db(), people.owner, people.tenant), file = randomUUID();
  const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Open Fields Ministry"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  const { withUser } = await import("../../src/server/tenancy");
  const set = await withUser(db(), people.owner, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb) as result`)).rows[0].result as { outcome: string });
  expect(set.outcome).toBe("ok");
  const fresh = await getBioPage(db(), people.owner, people.tenant);
  await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: fresh.version });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

describe("public ministry events", () => {
  it("shows nothing until an owner lists an event", async () => {
    await event("Quiet gathering");
    expect(await publicMinistryEvents(db(), handle)).toEqual([]);
  });

  it("lists a published, listed event with its public facts and no private ones", async () => {
    const id = await event("Sunday gathering");
    expect(await getEventPublicPage(db(), people.owner, people.tenant, id)).toEqual({ listed: false, online: false, slug: null });
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false });
    expect(page.slug).toMatch(/^sunday-gathering-[0-9a-f]{6}$/);
    const events = await publicMinistryEvents(db(), handle);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ slug: page.slug, title: "Sunday gathering", online: false, location: "12 Main Street, Orlando", capacity: 40, going: 0, timeZone: "America/New_York" });
    expect(Object.keys(events[0]).sort()).toEqual(["capacity", "description", "endsAt", "going", "id", "location", "online", "slug", "startsAt", "timeZone", "title"]);
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.title).toBe("Sunday gathering");
  });

  it("hides the place of an online event and keeps the slug when it is unlisted and listed again", async () => {
    const id = await event("Prayer night", { location: "A private room" });
    const first = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: true });
    expect((await publicMinistryEvent(db(), handle, first.slug!))).toMatchObject({ online: true, location: null });
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: true });
    expect(await publicMinistryEvent(db(), handle, first.slug!)).toBeNull();
    expect((await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: true })).slug).toBe(first.slug);
  });

  it("never lists drafts, cancelled or finished events in the list, and serves a finished one only by its slug", async () => {
    const draft = await event("Draft event", {}, false);
    await setEventPublicPage(db(), people.owner, people.tenant, draft, { listed: true, online: false });
    const cancelled = await event("Cancelled event");
    const c = await setEventPublicPage(db(), people.owner, people.tenant, cancelled, { listed: true, online: false });
    await transitionEvent(db(), people.owner, people.tenant, cancelled, { action: "cancel", version: 2 });
    const past = await event("Past event");
    const p = await setEventPublicPage(db(), people.owner, people.tenant, past, { listed: true, online: false });
    await fixture.admin.query("update events set starts_at=now()-interval '3 hours', ends_at=now()-interval '2 hours' where id=$1", [past]);
    const titles = (await publicMinistryEvents(db(), handle)).map((e) => e.title);
    expect(titles).not.toContain("Draft event"); expect(titles).not.toContain("Cancelled event"); expect(titles).not.toContain("Past event");
    expect(await publicMinistryEvent(db(), handle, c.slug!)).toBeNull();
    expect((await publicMinistryEvent(db(), handle, p.slug!))?.title).toBe("Past event");
  });

  it("counts going guests without naming anyone", async () => {
    const id = await event("Counted event");
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false });
    await fixture.admin.query("insert into event_rsvps(tenant_id,event_id,user_id,state,sources) values($1,$2,$3,'going','{}'::jsonb)", [people.tenant, id, people.member]);
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.going).toBe(1);
  });

  it("answers the same nothing for an unknown, malformed or unpublished address", async () => {
    expect(await publicMinistryEvents(db(), "no-such-handle")).toEqual([]);
    expect(await publicMinistryEvents(db(), "Bad Handle!")).toEqual([]);
    expect(await publicMinistryEvent(db(), handle, "../etc")).toBeNull();
  });

  it("lets only an owner or admin list an event, and only in their own ministry", async () => {
    const id = await event("Staff only");
    for (const user of [people.member, people.viewer, people.outsider]) expect(await status(setEventPublicPage(db(), user, people.tenant, id, { listed: true, online: false }))).toBe(404);
    expect(await status(getEventPublicPage(db(), people.member, people.tenant, id))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.admin, people.tenant, id, { listed: true, online: false }))).toBe(200);
    // An owner of another ministry cannot list this ministry's event, nor reach it through their own ministry's id.
    expect(await status(setEventPublicPage(db(), people.outsider, people.other, id, { listed: true, online: false }))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.owner, people.tenant, randomUUID(), { listed: true, online: false }))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true }))).toBe(400);
  });

  it("lets only an admitted signed-in visitor RSVP, through the existing event rules", async () => {
    const id = await event("Members lunch");
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false });
    // Not admitted yet: a ministry member without access and an outsider both get the same 404 as an unknown event.
    for (const user of [people.member, people.outsider]) expect(await status(rsvpPublicEvent(db(), user, handle, page.slug!, { state: "going" }))).toBe(404);
    expect(await status(rsvpPublicEvent(db(), people.member, handle, "unknown-event", { state: "going" }))).toBe(404);
    expect(await status(rsvpPublicEvent(db(), people.member, handle, page.slug!, { state: "maybe" }))).toBe(400);
    // Admitted through a published community the event is placed in.
    const { id: community } = await createCommunity(db(), people.owner, people.tenant, { name: "Lunch circle", slug: "lunch-circle" });
    await fixture.admin.query("update communities set status='published' where id=$1", [community]);
    await fixture.admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3)", [people.tenant, id, community]);
    await fixture.admin.query("insert into community_memberships(tenant_id,community_id,user_id,status) values ($1,$2,$3,'active')", [people.tenant, community, people.member]);
    await fixture.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values ($1,$2,'community',$3,'admin_grant')", [people.tenant, people.member, community]);
    expect(await rsvpPublicEvent(db(), people.member, handle, page.slug!, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.going).toBe(1);
    expect(await rsvpPublicEvent(db(), people.member, handle, page.slug!, { state: "not_going" })).toEqual({ outcome: "ok", rsvp: "not_going" });
    expect(await status(rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going" }))).toBe(404);
  });

  it("returns nothing once the page is unpublished", async () => {
    expect((await publicMinistryEvents(db(), handle)).length).toBeGreaterThan(0);
    const page = await getBioPage(db(), people.owner, people.tenant);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: page.version });
    expect(await publicMinistryEvents(db(), handle)).toEqual([]);
  });
});
