import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { getEventPublicPage, publicMinistryEvent, publicMinistryEvents, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { publishedLandingCounts } from "../../src/server/website-hub";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../src/db/schema";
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

it("Publish > Pages counts published landing pages only for those who may open them", async () => {
  vi.stubEnv("HARVEST_LINK_IN_BIO", "1");
  const before = await publishedLandingCounts(db(), people.owner, people.tenant);
  const id = await event("Counted gathering");
  await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
  expect((await publishedLandingCounts(db(), people.owner, people.tenant)).eventPages).toBe((before.eventPages ?? 0) + 1);
  await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: false, showLocation: false });
  expect((await publishedLandingCounts(db(), people.owner, people.tenant)).eventPages).toBe(before.eventPages);
  expect((await publishedLandingCounts(db(), people.outsider, people.tenant)).eventPages).toBeNull();
});

describe("public ministry events", () => {
  it("shows nothing until an owner lists an event", async () => {
    await event("Quiet gathering");
    expect(await publicMinistryEvents(db(), handle)).toEqual([]);
  });

  it("lists a published, listed event with its public facts and no private ones", async () => {
    const id = await event("Sunday gathering");
    expect(await getEventPublicPage(db(), people.owner, people.tenant, id)).toEqual({ listed: false, online: false, showLocation: false, slug: null });
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: true });
    expect(page.slug).toMatch(/^sunday-gathering-[0-9a-f]{6}$/);
    const events = await publicMinistryEvents(db(), handle);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ slug: page.slug, title: "Sunday gathering", online: false, location: "12 Main Street, Orlando", capacity: 40, going: null, timeZone: "America/New_York" });
    expect(Object.keys(events[0]).sort()).toEqual(["capacity", "description", "endsAt", "going", "id", "location", "online", "slug", "startsAt", "timeZone", "title"]);
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.title).toBe("Sunday gathering");
  });

  it("hides the place of an online event and keeps the slug when it is unlisted and listed again", async () => {
    const id = await event("Prayer night", { location: "A private room" });
    const first = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: true, showLocation: false });
    expect((await publicMinistryEvent(db(), handle, first.slug!))).toMatchObject({ online: true, location: null });
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: true, showLocation: false });
    expect(await publicMinistryEvent(db(), handle, first.slug!)).toBeNull();
    expect((await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: true, showLocation: false })).slug).toBe(first.slug);
  });

  it("never lists drafts, cancelled or finished events in the list, and serves a finished one only by its slug", async () => {
    const draft = await event("Draft event", {}, false);
    await setEventPublicPage(db(), people.owner, people.tenant, draft, { listed: true, online: false, showLocation: true });
    const cancelled = await event("Cancelled event");
    const c = await setEventPublicPage(db(), people.owner, people.tenant, cancelled, { listed: true, online: false, showLocation: true });
    await transitionEvent(db(), people.owner, people.tenant, cancelled, { action: "cancel", version: 2 });
    const past = await event("Past event");
    const p = await setEventPublicPage(db(), people.owner, people.tenant, past, { listed: true, online: false, showLocation: true });
    await fixture.admin.query("update events set starts_at=now()-interval '3 hours', ends_at=now()-interval '2 hours' where id=$1", [past]);
    const titles = (await publicMinistryEvents(db(), handle)).map((e) => e.title);
    expect(titles).not.toContain("Draft event"); expect(titles).not.toContain("Cancelled event"); expect(titles).not.toContain("Past event");
    expect(await publicMinistryEvent(db(), handle, c.slug!)).toBeNull();
    expect((await publicMinistryEvent(db(), handle, p.slug!))?.title).toBe("Past event");
  });

  it("counts going guests without naming anyone", async () => {
    const id = await event("Counted event");
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: true });
    await fixture.admin.query("insert into event_rsvps(tenant_id,event_id,user_id,state,sources) values($1,$2,$3,'going','{}'::jsonb)", [people.tenant, id, people.member]);
    // Under five, a visitor is not told: the number could point at who.
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.going).toBeNull();
    for (const user of [people.owner, people.admin, people.viewer, people.outsider]) await fixture.admin.query("insert into event_rsvps(tenant_id,event_id,user_id,state,sources) values($1,$2,$3,'going','{}'::jsonb)", [people.tenant, id, user]);
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.going).toBe(5);
    expect((await publicMinistryEvents(db(), handle)).find((item) => item.slug === page.slug)?.going).toBe(5);
  });

  it("answers the same nothing for an unknown, malformed or unpublished address", async () => {
    expect(await publicMinistryEvents(db(), "no-such-handle")).toEqual([]);
    expect(await publicMinistryEvents(db(), "Bad Handle!")).toEqual([]);
    expect(await publicMinistryEvent(db(), handle, "../etc")).toBeNull();
  });

  it("lets only an owner or admin list an event, and only in their own ministry", async () => {
    const id = await event("Staff only");
    for (const user of [people.member, people.viewer, people.outsider]) expect(await status(setEventPublicPage(db(), user, people.tenant, id, { listed: true, online: false, showLocation: true }))).toBe(404);
    expect(await status(getEventPublicPage(db(), people.member, people.tenant, id))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.admin, people.tenant, id, { listed: true, online: false, showLocation: true }))).toBe(200);
    // An owner of another ministry cannot list this ministry's event, nor reach it through their own ministry's id.
    expect(await status(setEventPublicPage(db(), people.outsider, people.other, id, { listed: true, online: false, showLocation: true }))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.owner, people.tenant, randomUUID(), { listed: true, online: false, showLocation: true }))).toBe(404);
    expect(await status(setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true }))).toBe(400);
  });

  it("keeps the place private unless the manager shows it", async () => {
    const id = await event("Private place");
    const hidden = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    expect(await publicMinistryEvent(db(), handle, hidden.slug!)).toMatchObject({ location: null });
    expect((await publicMinistryEvents(db(), handle)).find((e) => e.slug === hidden.slug)?.location).toBeNull();
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: true });
    expect((await publicMinistryEvent(db(), handle, hidden.slug!))?.location).toBe("12 Main Street, Orlando");
    // An online event never shows a place, even with the switch on.
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: true, showLocation: true });
    expect((await publicMinistryEvent(db(), handle, hidden.slug!))?.location).toBeNull();
  });

  // U01-01 lock audit: a row lock under FORCE row security silently locks nothing without an UPDATE policy. Holding the event row proves this one waits.
  it("takes the event row lock before counting the seats", async () => {
    const id = await event("Locked lunch", { capacity: 1 });
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    const separate = new Pool({ connectionString: fixture.appURL, max: 1 });
    try {
      await fixture.admin.query("begin");
      await fixture.admin.query("select 1 from events where id = $1 for update", [id]);
      const waiting = rsvpPublicEvent(drizzle(separate, { schema }), people.viewer, handle, page.slug!, { state: "going" });
      const early = await Promise.race([waiting.then(() => "finished"), new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 1_500))]);
      expect(early).toBe("waiting");
      await fixture.admin.query("commit");
      expect(await waiting).toEqual({ outcome: "ok", rsvp: "going" });
    } finally {
      await fixture.admin.query("rollback").catch(() => undefined);
      await separate.end();
    }
  });

  it("lets a signed-in visitor RSVP to a listed public event only: own row, capacity under lock, cancel, nothing else created", async () => {
    const { rsvpEvent, getEvent, eventRoster } = await import("../../src/server/events");
    const id = await event("Open lunch", { capacity: 2 });
    for (const user of [people.member, people.outsider]) expect(await status(rsvpPublicEvent(db(), user, handle, "open-lunch-000000", { state: "going" }))).toBe(404);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    // Not listed yet is the same 404 through the generic route for a non-member.
    expect(await status(rsvpEvent(db(), people.outsider, people.tenant, id, { state: "going", expectedVersion: 0 }))).toBe(404);
    expect(await status(rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "maybe" }))).toBe(400);
    expect(await status(rsvpPublicEvent(db(), people.outsider, handle, "unknown-event", { state: "going" }))).toBe(404);
    expect(await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    expect(await rsvpPublicEvent(db(), people.member, handle, page.slug!, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    // Capacity 2 is full for the next visitor, and repeating an existing "going" is not refused.
    expect(await rsvpPublicEvent(db(), people.viewer, handle, page.slug!, { state: "going" })).toEqual({ outcome: "full" });
    expect(await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    // The stored count: a visitor is not told a number under five.
    const stored = async () => (await fixture.admin.query("select count(*)::int as n from event_rsvps where tenant_id=$1 and event_id=$2 and state='going'", [people.tenant, id])).rows[0].n;
    expect(await stored()).toBe(2);
    // The generic routes stay closed to a visitor: no event read, no roster, no RSVP through the member path.
    expect(await status(getEvent(db(), people.outsider, people.tenant, id))).toBe(404);
    expect(await status(eventRoster(db(), people.outsider, people.tenant, id, null))).toBe(404);
    expect(await status(rsvpEvent(db(), people.outsider, people.tenant, id, { state: "going", expectedVersion: 1 }))).toBe(404);
    // Cancelling frees the seat; the host sees the visitor in the roster; only the caller's own row ever changes.
    expect(await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "not_going" })).toEqual({ outcome: "ok", rsvp: "not_going" });
    expect(await stored()).toBe(1);
    expect((await eventRoster(db(), people.owner, people.tenant, id, null)).map((r) => r.userId)).toContain(people.outsider);
    expect((await fixture.admin.query("select user_id, state from event_rsvps where event_id=$1 order by user_id", [id])).rows.map((r) => `${r.user_id}:${r.state}`).sort())
      .toEqual([`${people.member}:going`, `${people.outsider}:not_going`].sort());
    // No membership, contact or message was created for the visitor.
    expect((await fixture.admin.query("select count(*)::int n from workspace_members where tenant_id=$1 and user_id=$2", [people.tenant, people.outsider])).rows[0].n).toBe(0);
    expect((await fixture.admin.query("select count(*)::int n from contacts where tenant_id=$1", [people.tenant])).rows[0].n).toBe(0);
    // Unlisting closes the visitor path and the visitor's row stops counting. A listed draft is closed too.
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: false, showLocation: false });
    expect(await status(rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going" }))).toBe(404);
    const draft = await event("Draft lunch", {}, false);
    const dpage = await setEventPublicPage(db(), people.owner, people.tenant, draft, { listed: true, online: false, showLocation: false });
    expect(await status(rsvpPublicEvent(db(), people.outsider, handle, dpage.slug!, { state: "going" }))).toBe(404);
  });

  it("returns nothing once the page is unpublished", async () => {
    expect((await publicMinistryEvents(db(), handle)).length).toBeGreaterThan(0);
    const page = await getBioPage(db(), people.owner, people.tenant);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: page.version });
    expect(await publicMinistryEvents(db(), handle)).toEqual([]);
  });
});
