import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { getEventPublicPage, publicAnswers, publicMinistryEvent, publicMinistryEvents, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { getEvent, saveEvent, transitionEvent } from "../../src/server/events";
import { publicEventArt, publicEventCoverResponse } from "../../src/server/public-event-cover";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { calmCoverVariant } from "../../src/components/cards/calm-cover";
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
    expect(Object.keys(events[0]).sort()).toEqual(["capacity", "description", "endsAt", "full", "going", "id", "location", "online", "slug", "startsAt", "timeZone", "title", "waitlist"]);
    expect((await publicMinistryEvent(db(), handle, page.slug!))?.title).toBe("Sunday gathering");
  });

  it("changes only the switch that was pressed, so a second admin's open screen never shows a hidden place again", async () => {
    const id = await event("Two screens", { location: "A private room" });
    // Both screens opened while the place was shown; one admin then hid it.
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: true });
    await setEventPublicPage(db(), people.owner, people.tenant, id, { only: "showLocation", on: false });
    // The other screen still shows it, and only takes the event off the page and puts it back.
    await setEventPublicPage(db(), people.admin, people.tenant, id, { only: "listed", on: false });
    expect(await setEventPublicPage(db(), people.admin, people.tenant, id, { only: "listed", on: true })).toMatchObject({ listed: true, online: false, showLocation: false });
    expect(await status(setEventPublicPage(db(), people.member, people.tenant, id, { only: "showLocation", on: true }))).toBe(404);
    await setEventPublicPage(db(), people.owner, people.tenant, id, { only: "listed", on: false });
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

  it("shows a signed-in person their own earlier answer on a single event, and nobody else's", async () => {
    const id = await event("Answered once");
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    await rsvpPublicEvent(db(), people.viewer, handle, page.slug!, { state: "going" });
    expect(await publicAnswers(db(), people.viewer, handle, page.slug!)).toEqual([{ slug: page.slug, state: "going" }]);
    expect(await publicAnswers(db(), people.admin, handle, page.slug!)).toEqual([]);
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: false, showLocation: false });
    expect(await publicAnswers(db(), people.viewer, handle, page.slug!)).toEqual([]);
    await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    await transitionEvent(db(), people.owner, people.tenant, id, { action: "cancel", version: (await getEvent(db(), people.owner, people.tenant, id) as { version: number }).version });
    expect(await publicAnswers(db(), people.viewer, handle, page.slug!)).toEqual([]);
  });

  it("returns nothing once the page is unpublished", async () => {
    expect((await publicMinistryEvents(db(), handle)).length).toBeGreaterThan(0);
    const page = await getBioPage(db(), people.owner, people.tenant);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: page.version });
    expect(await publicMinistryEvents(db(), handle)).toEqual([]);
  });
});

describe("the cover of a public event (0334)", () => {
  // Earlier tests take the page down: it is published and Public again here.
  beforeAll(async () => {
    const page = await getBioPage(db(), people.owner, people.tenant);
    if (page.status !== "published") await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: page.version });
    await fixture.admin.query("update bio_pages set visibility='public' where tenant_id=$1", [people.tenant]);
  });
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const noted = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 3, 116, 69, 88, 116, 71, 80, 83, 0, 0, 0, 0, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  async function withCover(title: string, listed = true, publish = true) {
    const id = await event(title, {}, publish), file = randomUUID(), key = `workspaces/${people.tenant}/events/${id}/files/${file}`;
    await fixture.admin.query("insert into event_files(id,tenant_id,event_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'c.png','image/png',20,$5,'ready')",
      [file, people.tenant, id, key, "d".repeat(64)]);
    await fixture.admin.query("update events set cover_file_id=$2 where id=$1", [id, file]);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    if (!listed) await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: false, online: false, showLocation: false });
    return { id, file, key, slug: page.slug! };
  }
  const storage = { presignDownload: async (key: string) => `https://storage.example.invalid/${key}` } as unknown as StorageAdapter;
  const answer = async (slug: string, bytes: Buffer = png) => {
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(bytes)));
    return publicEventCoverResponse(db(), handle, slug, () => storage);
  };
  const gone = async (slug: string) => {
    const response = await answer(slug);
    expect([response.status, response.headers.get("cache-control"), await response.text()]).toEqual([404, "no-store", ""]);
  };

  it("serves the picture of a published, listed event, without its storage address", async () => {
    const { slug } = await withCover("Cover gathering");
    expect((await publicEventArt(db(), handle, slug)).hasCover).toBe(true);
    expect((await publicEventArt(db(), handle, "no-such-event"))).toEqual({ hasCover: false, variant: undefined });
    const response = await answer(slug);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(png);
    expect(Object.fromEntries(response.headers)).toMatchObject({ "content-type": "image/png", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    expect(JSON.stringify([...response.headers])).not.toContain("workspaces/");
  });

  it("answers the same nothing for a draft, a cancelled, an unlisted and an unknown event", async () => {
    await gone((await withCover("Draft cover", true, false)).slug);
    const cancelled = await withCover("Cancelled cover");
    await transitionEvent(db(), people.owner, people.tenant, cancelled.id, { action: "cancel", version: 2 });
    await gone(cancelled.slug);
    const taken = await withCover("Withdrawn cover");
    expect((await answer(taken.slug)).status).toBe(200);
    await setEventPublicPage(db(), people.owner, people.tenant, taken.id, { listed: false, online: false, showLocation: false });
    await gone(taken.slug);
    await gone("no-such-event");
  });

  it("answers nothing when the ministry's page is not public or not published", async () => {
    const { id, slug } = await withCover("Page gate cover");
    await fixture.admin.query("update bio_pages set visibility='unlisted' where tenant_id=$1", [people.tenant]);
    await gone(slug);
    // The page itself still draws the event's own landscape, the one the team sees.
    expect(await publicEventArt(db(), handle, slug)).toEqual({ hasCover: false, variant: calmCoverVariant(id) });
    await fixture.admin.query("update bio_pages set visibility='public' where tenant_id=$1", [people.tenant]);
    const version = async () => (await getBioPage(db(), people.owner, people.tenant)).version;
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: await version() });
    await gone(slug);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: await version() });
    expect((await answer(slug)).status).toBe(200);
  });

  it("never serves a picture that still carries hidden notes, or one that is retired", async () => {
    const { slug, file } = await withCover("Noted cover");
    expect((await answer(slug, noted)).status).toBe(404);
    await fixture.admin.query("update events set cover_file_id=null where cover_file_id=$1", [file]);
    await gone(slug);
  });

  it("never gives a place that is not public to a stranger or to another ministry", async () => {
    const { id, slug } = await withCover("Private place");
    expect((await publicMinistryEvent(db(), handle, slug))?.location).toBeNull();
    expect((await publicMinistryEvents(db(), handle)).find((row) => row.slug === slug)?.location).toBeNull();
    expect(await status(getEvent(db(), people.outsider, people.tenant, id))).toBe(404);
    expect(await status(getEvent(db(), people.outsider, people.other, id))).toBe(404);
    const search = (await fixture.admin.query("select public.public_event_search('private place', null, null, null, null, 24) as result")).rows[0].result;
    const found = (search as { slug: string; place: string | null }[]).filter((row) => row.slug === slug);
    expect(found.map((row) => row.place)).toEqual([null]);
  });
});
