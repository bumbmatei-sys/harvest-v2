import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { createCommunity } from "../../src/server/communities";
import { communityReplay } from "../../src/server/community-extras";
import { rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { dueEventReminders, listMyEvents, myEventCalendarFile } from "../../src/server/my-events";
import { personalCalendar } from "../../src/server/personal-calendar";
import { personalEventList } from "../../src/server/personal-events";
import { getEvent } from "../../src/server/events";
import type { EventItem } from "../../src/lib/event-view";
import { withMemberRsvpWays, withRsvpWays } from "../../src/server/personal-rsvp";
import { rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { withUser } from "../../src/server/tenancy";
import { changeMemberAccess } from "../../src/server/access";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let circle: string;
const handle = "my-events-test";
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

async function event(title: string, over: Record<string, unknown> = {}) {
  const id = randomUUID();
  await saveEvent(f.db, people.owner, people.tenant, id, { version: 0, title, description: "Worship and lunch.", timeZone: "America/New_York",
    startsAt: when(600), endsAt: when(700), capacity: 40, joinUrl: null, location: "12 Synthetic Street", reminderMinutes: 60, ...over });
  await transitionEvent(f.db, people.owner, people.tenant, id, { action: "publish", version: 1 });
  return id;
}
async function listed(id: string, showLocation = true) {
  return (await setEventPublicPage(f.db, people.owner, people.tenant, id, { listed: true, online: false, showLocation })).slug!;
}
const titles = async (user: string) => (await listMyEvents(f.db, user))!.map((item) => item.title);
const item = async (user: string, id: string) => (await listMyEvents(f.db, user))!.find((entry) => entry.eventId === id);

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_EVENT_CHECKINS", "1");
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "myev");
  const page = await getBioPage(f.db, people.owner, people.tenant);
  const saved = await saveBioDraft(f.db, people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Open Fields Ministry"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  // Publishing needs a ready photo, as the editor produces it.
  const file = randomUUID();
  await f.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  await withUser(f.db, people.owner, (tx) => tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
  await transitionBioPage(f.db, people.owner, people.tenant, { action: "publish", version: (await getBioPage(f.db, people.owner, people.tenant)).version });
  circle = (await createCommunity(f.db, people.owner, people.tenant, { name: "Events circle", slug: "my-events-circle" })).id;
  await f.admin.query("update communities set status='published' where id=$1", [circle]);
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,status) values ($1,$2,$3,'active')", [people.tenant, circle, people.member]);
  await f.admin.query(`insert into entitlements (tenant_id,id,user_id,resource_type,resource_id,source) values ($1,$2,$3,'community',$4,'admin_grant')`,
    [people.tenant, randomUUID(), people.member, circle]);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await f?.close(); });

describe("my events", () => {
  it("lists a public registration from a ministry the person never joined, with only what the public page shows", async () => {
    const id = await event("Open lunch"), slug = await listed(id, false);
    await rsvpPublicEvent(f.db, people.outsider, handle, slug, { state: "going" });
    const mine = await item(people.outsider, id);
    expect(mine).toMatchObject({ tenantId: people.tenant, title: "Open lunch", rsvp: "going", status: "published", location: null,
      hostName: "Open Fields Ministry", communitySlug: null, publicPath: `/l/${handle}/events/${slug}`, passPath: `/api/workspaces/${people.tenant}/events/${id}/pass`,
      calendarPath: `/api/account/events/${people.tenant}/${id}/calendar`, reminderMinutes: 60, replay: null });
    expect(Date.parse(mine!.remindAt!)).toBe(Date.parse(mine!.startsAt) - 3_600_000);
    // Nobody else sees it, and it gives no membership.
    expect(await titles(people.viewer)).toEqual([]);
    const file = await myEventCalendarFile(f.db, people.outsider, people.tenant, id);
    expect(file.headers.get("content-type")).toContain("text/calendar");
    expect(file.headers.get("cache-control")).toBe("private, no-store");
    const ics = await file.text();
    expect(ics).toContain("SUMMARY:Open lunch");
    expect(ics).not.toContain("Synthetic Street");
    await expect(myEventCalendarFile(f.db, people.viewer, people.tenant, id)).rejects.toMatchObject({ status: 404 });
  });

  it("drops a declined or unlisted public registration and keeps a cancelled one as cancelled", async () => {
    const declined = await event("Declined picnic"), declinedSlug = await listed(declined);
    await rsvpPublicEvent(f.db, people.outsider, handle, declinedSlug, { state: "going" });
    await rsvpPublicEvent(f.db, people.outsider, handle, declinedSlug, { state: "not_going" });
    const hidden = await event("Hidden picnic"), hiddenSlug = await listed(hidden);
    await rsvpPublicEvent(f.db, people.outsider, handle, hiddenSlug, { state: "going" });
    expect(await titles(people.outsider)).toContain("Hidden picnic");
    await setEventPublicPage(f.db, people.owner, people.tenant, hidden, { listed: false, online: false, showLocation: true });
    const cancelled = await event("Cancelled picnic"), cancelledSlug = await listed(cancelled);
    await rsvpPublicEvent(f.db, people.outsider, handle, cancelledSlug, { state: "going" });
    await transitionEvent(f.db, people.owner, people.tenant, cancelled, { action: "cancel", version: 2 });
    const mine = await titles(people.outsider);
    expect(mine).not.toContain("Declined picnic");
    expect(mine).not.toContain("Hidden picnic");
    expect((await item(people.outsider, cancelled))).toMatchObject({ status: "cancelled", remindAt: null, passPath: null, publicPath: `/l/${handle}/events/${cancelledSlug}` });
  });

  it("lists a member's community registration with its community and pass, until access ends", async () => {
    const id = await event("Circle night");
    await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
    await rsvpEvent(f.db, people.member, people.tenant, id, { state: "going", expectedVersion: 0 });
    expect(await item(people.member, id)).toMatchObject({ hostName: "Events circle", communitySlug: "my-events-circle", location: "12 Synthetic Street",
      passPath: `/api/workspaces/${people.tenant}/events/${id}/pass`, publicPath: null });
    await f.admin.query("update community_memberships set status='left' where community_id=$1 and user_id=$2", [circle, people.member]);
    expect(await item(people.member, id)).toBeUndefined();
    await expect(myEventCalendarFile(f.db, people.member, people.tenant, id)).rejects.toMatchObject({ status: 404 });
    await f.admin.query("update community_memberships set status='active' where community_id=$1 and user_id=$2", [circle, people.member]);
  });

  it("offers the replay of a past community event the person registered for", async () => {
    const id = await event("Replayed night");
    await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
    await rsvpEvent(f.db, people.member, people.tenant, id, { state: "going", expectedVersion: 0 });
    await f.admin.query("update events set starts_at=now()-interval '3 hours', ends_at=now()-interval '2 hours' where id=$1", [id]);
    await communityReplay(f.db, people.owner, "my-events-circle", id, { body: { replay: { url: "https://example.org/replay", recap: "Synthetic recap" } } });
    expect(await item(people.member, id)).toMatchObject({ passPath: null, remindAt: null, replay: { url: "https://example.org/replay" } });
  });

  it("leaves out events that ended more than 99 days ago", async () => {
    const id = await event("Old gathering"), slug = await listed(id);
    await rsvpPublicEvent(f.db, people.outsider, handle, slug, { state: "going" });
    await f.admin.query("update events set starts_at=now()-interval '101 days', ends_at=now()-interval '100 days' where id=$1", [id]);
    expect(await item(people.outsider, id)).toBeUndefined();
  });

  it("shows a registration in Events and Calendar, and its reminder once due, also without joining a community", async () => {
    const soon = await event("Soon supper", { startsAt: when(30), endsAt: when(90) }), soonSlug = await listed(soon);
    await rsvpPublicEvent(f.db, people.outsider, handle, soonSlug, { state: "going" });
    // A member's "maybe" through their community: listed with that answer, and no reminder.
    const later = await event("Later supper", { startsAt: when(40), endsAt: when(90) });
    await setEventPlacement(f.db, people.owner, people.tenant, later, circle, true);
    await rsvpEvent(f.db, people.member, people.tenant, later, { state: "maybe", expectedVersion: 0 });
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const calendar = await personalCalendar(f.db, people.outsider, { from: day(-2), to: day(5) });
    expect(calendar.events.find((row) => row.id === soon)).toMatchObject({ rsvp: "going", href: `/l/${handle}/events/${soonSlug}` });
    const theirs = await personalCalendar(f.db, people.member, { from: day(-2), to: day(5) });
    expect(theirs.events.find((row) => row.id === later)).toMatchObject({ rsvp: "maybe", href: `/communities/my-events-circle/events/${later}` });
    expect(theirs.events.filter((row) => row.id === later)).toHaveLength(1);
    const tab = async (view: "upcoming" | "going") => (await personalEventList(f.db, people.outsider, view, Date.now()))!.map((row) => row.event.id);
    expect(await tab("upcoming")).toContain(soon);
    expect(await tab("going")).toContain(soon);
    // Only the event whose reminder time (an hour before) has passed, and only for a "going" answer.
    const due = (await dueEventReminders(f.db, people.outsider)).map((row) => row.title);
    expect(due).toContain("Soon supper");
    expect((await dueEventReminders(f.db, people.member)).map((row) => row.title)).not.toContain("Later supper");
    expect(await dueEventReminders(f.db, people.viewer)).toEqual([]);
  });

  it("lets an owner answer from their own list: in a community there, in none through the public page, else not at all", async () => {
    const placed = await event("Owner circle evening");
    await setEventPlacement(f.db, people.owner, people.tenant, placed, circle, true);
    const open = await event("Owner open evening"), openSlug = await listed(open);
    const closed = await event("Owner closed evening");
    const ways = async () => new Map((await withRsvpWays(f.db, people.owner, (await personalEventList(f.db, people.owner, "upcoming", Date.now()))!)).map((row) => [row.event.id, row]));
    const before = await ways();
    expect(before.get(placed)!.way).toEqual({ kind: "community" });
    expect(before.get(open)!.way).toEqual({ kind: "public", handle, slug: openSlug });
    expect(before.get(closed)!.way).toBeNull();
    // The community route refuses the two that are in no community: that was the "Community not found" answer.
    await expect(rsvpEvent(f.db, people.owner, people.tenant, open, { state: "going", expectedVersion: 0 })).rejects.toMatchObject({ status: 404 });
    // Both routes take the answer and a change of it.
    await rsvpEvent(f.db, people.owner, people.tenant, placed, { state: "going", expectedVersion: 0 });
    await rsvpPublicEvent(f.db, people.owner, handle, openSlug, { state: "going" });
    const going = await ways();
    expect([going.get(placed)!.event.rsvp, going.get(open)!.event.rsvp]).toEqual(["going", "going"]);
    // The community's Events tab and event page use the same check, and show what was answered on the public page.
    const asMember = await withMemberRsvpWays(f.db, people.owner, people.tenant, await Promise.all([placed, open, closed].map((id) => getEvent(f.db, people.owner, people.tenant, id))) as EventItem[]);
    expect(asMember.map((row) => [row.way?.kind ?? null, row.event.rsvp])).toEqual([["community", "going"], ["public", "going"], [null, null]]);
    await rsvpEvent(f.db, people.owner, people.tenant, placed, { state: "not_going", expectedVersion: 1 });
    await rsvpPublicEvent(f.db, people.owner, handle, openSlug, { state: "not_going" });
    const after = await ways();
    expect(after.get(placed)!.event.rsvp).toBe("not_going");
    expect(after.get(open)!.event.rsvp).toBeNull();
    // A public registration of someone outside the ministry answers where it was made.
    await rsvpPublicEvent(f.db, people.outsider, handle, openSlug, { state: "going" });
    const theirs = (await withRsvpWays(f.db, people.outsider, (await personalEventList(f.db, people.outsider, "upcoming", Date.now()))!)).find((row) => row.event.id === open)!;
    expect(theirs.way).toEqual({ kind: "public", handle, slug: openSlug });
  });

  it("keeps the answer buttons from the ninth week of a weekly event on", async () => {
    const weekly: string[] = [];
    for (let week = 1; week <= 11; week++) {
      const id = await event("Weekly study", { startsAt: when(week * 7 * 24 * 60), endsAt: when(week * 7 * 24 * 60 + 60) });
      await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
      weekly.push(id);
    }
    const rows = await withMemberRsvpWays(f.db, people.owner, people.tenant, await Promise.all(weekly.map((id) => getEvent(f.db, people.owner, people.tenant, id))) as EventItem[]);
    expect(rows.map((row) => row.way?.kind)).toEqual(Array(11).fill("community"));
    // The last one takes an answer and its withdrawal.
    await rsvpEvent(f.db, people.owner, people.tenant, weekly[10]!, { state: "going", expectedVersion: 0 });
    await rsvpEvent(f.db, people.owner, people.tenant, weekly[10]!, { state: "not_going", expectedVersion: 1 });
  });

  it("offers a collaborator who manages communities no community answer to an event in no community", async () => {
    await changeMemberAccess(f.db, people.owner, people.tenant, { userId: people.member, role: "collaborator", grants: { communities: "manage" } });
    const id = await event("Staff room evening");
    const [row] = await withMemberRsvpWays(f.db, people.member, people.tenant, [await getEvent(f.db, people.member, people.tenant, id) as EventItem]);
    expect(row!.way).toBeNull();
    await expect(rsvpEvent(f.db, people.member, people.tenant, id, { state: "going", expectedVersion: 0 })).rejects.toMatchObject({ status: 404 });
  });

  it("looks the public pages of a manager's events up together, however many there are", async () => {
    const found = async (count: number) => Promise.all(Array.from({ length: count }, async (_, index) => {
      const id = await event(`Outside evening ${count}-${index}`);
      // Every second one is on the public page.
      if (index % 2 === 0) await listed(id);
      return await getEvent(f.db, people.owner, people.tenant, id) as EventItem;
    }));
    const few = await found(2), many = await found(9);
    const transactions = vi.spyOn(f.db, "transaction");
    const read = async (events: EventItem[]) => {
      transactions.mockClear();
      const rows = await withMemberRsvpWays(f.db, people.owner, people.tenant, events);
      return { ways: rows.map((row) => row.way?.kind ?? null), cost: transactions.mock.calls.length };
    };
    const small = await read(few), large = await read(many);
    transactions.mockRestore();
    expect(small.ways).toEqual(["public", null]);
    expect(large.ways).toEqual(Array.from({ length: 9 }, (_, index) => index % 2 === 0 ? "public" : null));
    expect(large.cost).toBe(small.cost);
  });

  it("answers nothing about another ministry's events", async () => {
    const id = await event("Private rota");
    await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
    const { rows: [row] } = await withUser(f.db, people.owner, (tx) => tx.execute<{ found: string[] }>(sql`select public.events_answerable(${people.other}::uuid, array[${id}::uuid]) as found`));
    expect(row!.found).toEqual([]);
  });

  it("opens no direct read of registrations to the app role", async () => {
    await expect(withUser(f.db, people.outsider, async (tx) => {
      await tx.execute(sql`select set_config('app.my_events', 'on', true)`);
      return tx.execute(sql`select * from event_rsvps`);
    })).rejects.toMatchObject({ cause: { code: "42501" } });
    const flags = await withUser(f.db, people.outsider, async (tx) => {
      await tx.execute(sql`select public.my_events()`);
      return (await tx.execute<{ a: string; b: string; c: string; d: string }>(sql`select current_setting('app.my_events', true) as a,
        current_setting('app.events_tenant', true) as b, current_setting('app.community_definer_tenant', true) as c,
        current_setting('app.bio_tenant', true) as d`)).rows[0];
    });
    expect(flags).toEqual({ a: "", b: "", c: "", d: "" });
  });
});

// Notices (0321): a published event's time or place changes, once per person while unread, never to the editor.
describe("event change notices", () => {
  it("tells a registered person once, shows the title only with their access, and marks it read", async () => {
    const { eventFeed, readEventNotices } = await import("../../src/server/event-notices");
    const id = await event("Moving lunch");
    await setEventPlacement(f.db, people.owner, people.tenant, id, circle, true);
    await rsvpEvent(f.db, people.member, people.tenant, id, { state: "going", expectedVersion: 0 });
    const change = (location: string) => f.admin.query("update events set location=$2 where id=$1", [id, location]);
    await change("14 Synthetic Street");
    await change("16 Synthetic Street");
    const moving = async (user: string) => (await eventFeed(f.db, user)).filter((row) => row.subject === "Moving lunch");
    const mine = await moving(people.member);
    expect(mine.map((row) => [row.subject, row.unread])).toEqual([["Moving lunch", true]]);
    expect(await moving(people.owner)).toEqual([]);
    await readEventNotices(f.db, people.member, "all");
    expect((await moving(people.member))[0].unread).toBe(false);
    // The event's own writer path fires it too.
    const current = (await f.admin.query("select version, starts_at, ends_at from events where id=$1", [id])).rows[0];
    await saveEvent(f.db, people.owner, people.tenant, id, { version: current.version, title: "Moving lunch", description: "Worship and lunch.", timeZone: "America/New_York",
      startsAt: when(900), endsAt: when(1000), capacity: 40, joinUrl: null, location: "16 Synthetic Street", reminderMinutes: 60 });
    expect((await moving(people.member)).filter((row) => row.unread)).toHaveLength(1);
    // 0335: switched off, a later change writes nothing new.
    const { setNoticeSwitch } = await import("../../src/server/notification-mutes");
    await readEventNotices(f.db, people.member, "all");
    await setNoticeSwitch(f.db, people.member, null, { kind: "event_changed", on: false });
    await change("18 Synthetic Street");
    expect((await moving(people.member)).filter((row) => row.unread)).toEqual([]);
  });
});
