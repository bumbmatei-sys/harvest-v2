import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { cancelledPublicEvent, publicAnswers, publicEventLink, publicMinistryEvent, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { eventFeed } from "../../src/server/event-notices";
import { getEventCheckinPass, saveEvent, transitionEvent } from "../../src/server/events";
import { myEventLink, myRegistration } from "../../src/server/my-events";
import { personalCalendar } from "../../src/server/personal-calendar";
import { closeMinistry, keepMinistry } from "../../src/server/ministry-closing";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// What guests see of an event: a cancellation with the ministry's words, the join link only for Going, a code for public registrations and the waiting list.
vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const handle = "guest-side-test";
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const link = "https://meet.example.test/evening";

async function event(title: string, over: Record<string, unknown> = {}) {
  const id = randomUUID();
  await saveEvent(db(), people.owner, people.tenant, id, { version: 0, title, description: "Together.", timeZone: "UTC", startsAt: when(20), endsAt: when(120), capacity: null, joinUrl: null, location: "Main hall", ...over });
  await transitionEvent(db(), people.owner, people.tenant, id, { action: "publish", version: 1 });
  const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: Boolean(over.joinUrl), showLocation: true });
  return { id, slug: page.slug! };
}
const version = async (id: string) => (await fixture.admin.query("select version from events where id=$1", [id])).rows[0].version as number;
const notices = async (user: string) => (await fixture.admin.query("select kind from event_notices where recipient_user_id=$1 and read_at is null order by created_at", [user])).rows.map((row) => row.kind as string);

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_EVENT_CHECKINS", "1");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "guests");
  const page = await getBioPage(db(), people.owner, people.tenant), file = randomUUID();
  const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Guest Side Ministry"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  const { withUser } = await import("../../src/server/tenancy");
  await withUser(db(), people.owner, async (tx) => tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version })}::jsonb)`));
  const fresh = await getBioPage(db(), people.owner, people.tenant);
  await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: fresh.version });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

describe("a cancelled event", () => {
  it("keeps its public page with the ministry's words, tells those who answered and stays theirs", async () => {
    const { id, slug } = await event("Summer picnic");
    expect(await cancelledPublicEvent(db(), handle, slug)).toBeNull();
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "going" });
    await transitionEvent(db(), people.owner, people.tenant, id, { action: "cancel", version: await version(id), message: "Heavy rain is on the way." });
    expect(await publicMinistryEvent(db(), handle, slug)).toBeNull();
    expect(await cancelledPublicEvent(db(), handle, slug)).toMatchObject({ title: "Summer picnic", location: "Main hall", message: "Heavy rain is on the way." });
    // Only the person who answered is told, in the app; nothing for someone who did not.
    expect(await notices(people.outsider)).toEqual(["cancelled"]);
    expect(await notices(people.viewer)).toEqual([]);
    expect(await myRegistration(db(), people.outsider, people.tenant, id)).toMatchObject({ status: "cancelled", cancelMessage: "Heavy rain is on the way.", rsvp: "going" });
    expect(await myRegistration(db(), people.viewer, people.tenant, id)).toBeNull();
    expect((await eventFeed(db(), people.outsider))[0]).toMatchObject({ kind: "event_cancelled", subject: "Summer picnic", href: `/account/events/${people.tenant}/${id}` });
  });

  it("takes a message only from the ministry's owners and admins", async () => {
    const { id } = await event("Quiet evening");
    const { withUser } = await import("../../src/server/tenancy");
    await transitionEvent(db(), people.owner, people.tenant, id, { action: "cancel", version: await version(id) });
    for (const user of [people.member, people.outsider]) {
      await withUser(db(), user, async (tx) => tx.execute(sql`select public.event_cancel_message(${people.tenant}::uuid, array[${id}]::uuid[], 'Not yours')`));
    }
    expect((await fixture.admin.query("select cancel_message from events where id=$1", [id])).rows[0].cancel_message).toBeNull();
  });
});

describe("an online event", () => {
  it("gives the link only to someone who answered Going", async () => {
    const { id, slug } = await event("Evening prayer online", { joinUrl: link, location: null });
    expect(await publicEventLink(db(), people.outsider, handle, slug)).toBeNull();
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "going" });
    expect((await publicEventLink(db(), people.outsider, handle, slug))?.url).toBe(link);
    expect((await myEventLink(db(), people.outsider, people.tenant, id))?.url).toBe(link);
    // Someone else, and the same person after changing their answer, get nothing; the public facts never carry it.
    expect(await myEventLink(db(), people.viewer, people.tenant, id)).toBeNull();
    expect(JSON.stringify(await publicMinistryEvent(db(), handle, slug))).not.toContain("meet.example.test");
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "not_going" });
    expect(await myEventLink(db(), people.outsider, people.tenant, id)).toBeNull();
  });
});

describe("a public registration and the waiting list", () => {
  it("has its own check-in code", async () => {
    const { id, slug } = await event("Open lunch");
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "going" });
    expect((await getEventCheckinPass(db(), people.outsider, people.tenant, id)).token).toBeTruthy();
    await expect(getEventCheckinPass(db(), people.viewer, people.tenant, id)).rejects.toThrow();
  });

  it("queues behind a full event, tells the next person when a seat comes free and keeps their place", async () => {
    const { id, slug } = await event("Family camp", { capacity: 1, startsAt: when(600), endsAt: when(700) });
    // Not full: there is nothing to wait for.
    expect(await rsvpPublicEvent(db(), people.viewer, handle, slug, { state: "waitlisted" })).toEqual({ outcome: "open" });
    expect(await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    expect((await publicMinistryEvent(db(), handle, slug))).toMatchObject({ full: true, waitlist: true });
    expect(await rsvpPublicEvent(db(), people.viewer, handle, slug, { state: "waitlisted" })).toEqual({ outcome: "ok", rsvp: "waitlisted" });
    expect(await rsvpPublicEvent(db(), people.member, handle, slug, { state: "waitlisted" })).toEqual({ outcome: "ok", rsvp: "waitlisted" });
    expect(await publicAnswers(db(), people.viewer, handle, slug)).toEqual([{ slug, state: "waitlisted" }]);
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "not_going" });
    expect(await notices(people.viewer)).toEqual(["seat_free"]);
    expect(await notices(people.member)).toEqual([]);
    // The one behind cannot jump the queue; the first takes the seat.
    expect(await rsvpPublicEvent(db(), people.member, handle, slug, { state: "going" })).toEqual({ outcome: "full" });
    expect(await rsvpPublicEvent(db(), people.viewer, handle, slug, { state: "going" })).toEqual({ outcome: "ok", rsvp: "going" });
    expect((await fixture.admin.query("select waitlisted_at from event_rsvps where event_id=$1 and user_id=$2", [id, people.viewer])).rows[0].waitlisted_at).toBeNull();
    // Leaving the list is an answer of Not going.
    expect(await rsvpPublicEvent(db(), people.member, handle, slug, { state: "not_going" })).toEqual({ outcome: "ok", rsvp: "not_going" });
  });
});

describe("news that must not get lost", () => {
  it("keeps an unread cancellation over later news of the series, leaves it off the calendar, and tells the line when the limit goes", async () => {
    const root = randomUUID(), first = await event("Weekly supper"), second = await event("Weekly supper again");
    await fixture.admin.query("update events set series_root=$1 where id=any($2)", [root, [first.id, second.id]]);
    for (const one of [first, second]) await rsvpPublicEvent(db(), people.viewer, handle, one.slug, { state: "going" });
    const range = { from: when(-1440).slice(0, 10), to: when(1440).slice(0, 10) };
    const listed = async () => (await personalCalendar(db(), people.viewer, range)).events.map((item) => item.title);
    expect(await listed()).toContain("Weekly supper");
    await transitionEvent(db(), people.owner, people.tenant, first.id, { action: "cancel", version: await version(first.id) });
    expect(await listed()).not.toContain("Weekly supper");
    await saveEvent(db(), people.owner, people.tenant, second.id, { version: await version(second.id), title: "Weekly supper again", description: "Together.", timeZone: "UTC", startsAt: when(40), endsAt: when(140), capacity: null, joinUrl: null, location: "Main hall" });
    expect((await eventFeed(db(), people.viewer)).filter((item) => item.subject?.startsWith("Weekly")).map((item) => item.kind)).toEqual(["event_cancelled"]);

    const camp = await event("Small room", { capacity: 1 });
    await rsvpPublicEvent(db(), people.outsider, handle, camp.slug, { state: "going" });
    await rsvpPublicEvent(db(), people.viewer, handle, camp.slug, { state: "waitlisted" });
    await saveEvent(db(), people.owner, people.tenant, camp.id, { version: await version(camp.id), title: "Small room", description: "Together.", timeZone: "UTC", startsAt: when(20), endsAt: when(120), capacity: null, joinUrl: null, location: "Main hall" });
    expect((await eventFeed(db(), people.viewer)).filter((item) => item.subject === "Small room").map((item) => item.kind)).toContain("event_seat_free");
  });
});

describe("a closing ministry", () => {
  it("gives no join link, registration or check-in code until it is kept", async () => {
    const { id, slug } = await event("Closing evening", { joinUrl: link, location: null });
    await rsvpPublicEvent(db(), people.outsider, handle, slug, { state: "going" });
    const theirs = async () => ({
      link: (await myEventLink(db(), people.outsider, people.tenant, id))?.url ?? null,
      // The public page is gone, so asking it is refused outright.
      publicLink: await publicEventLink(db(), people.outsider, handle, slug).then((got) => got?.url ?? null, () => null),
      registration: await myRegistration(db(), people.outsider, people.tenant, id),
      pass: await getEventCheckinPass(db(), people.outsider, people.tenant, id).then(() => true, () => false),
    });
    expect(await theirs()).toMatchObject({ link, publicLink: link, registration: { rsvp: "going" }, pass: true });
    await closeMinistry(db(), people.owner, people.tenant, new Date(), { name: "guests ministry" });
    expect(await theirs()).toEqual({ link: null, publicLink: null, registration: null, pass: false });
    await keepMinistry(db(), people.owner, people.tenant, new Date());
    expect(await theirs()).toMatchObject({ link, publicLink: link, registration: { rsvp: "going" }, pass: true });
  });
});
