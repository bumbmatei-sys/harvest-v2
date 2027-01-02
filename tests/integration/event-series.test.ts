import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  eventSeries, extendAllSeries, getEvent, repeatEvent, rsvpEvent, saveEvent, saveEventSeries, setEventPlacement, transitionEvent, transitionEventSeries,
} from "../../src/server/events";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
import { publicAnswers, publicMinistryEvent, publicMinistryEvents, rsvpPublicEvent, setEventPublicPage } from "../../src/server/public-events";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { sql } from "drizzle-orm";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { closeMinistry, keepMinistry, restoreEventAfterClosing } from "../../src/server/ministry-closing";
import { eventFeed } from "../../src/server/event-notices";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { addDays, offsetOn, seriesCalendar, seriesZone, todayIn } from "./event-series-calendar";

vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const zone = seriesZone, handle = "series-fields-test";
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
/** The wall clock in the ministry's zone, so each expectation reads like a church calendar. */
const local = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
const cal = seriesCalendar(todayIn(new Date()));
/** A day of the ordinary month, its "MM-DD", and a wall-clock time on any day in the ministry's zone. */
const day = cal.date, md = (n: number) => day(n).slice(5);
const at = (date: string, time: string) => `${date}T${time}:00${offsetOn(date)}`;
const body = (title: string, date: string, over: Record<string, unknown> = {}) => ({ title, description: "Worship.", timeZone: zone,
  startsAt: at(date, "10:00"), endsAt: at(date, "11:30"), capacity: 40, joinUrl: null, location: "12 Main Street", ...over });
async function single(title: string, date: string, over: Record<string, unknown> = {}, publish = false) {
  const id = randomUUID();
  await saveEvent(db(), people.owner, people.tenant, id, { version: 0, ...body(title, date, over) });
  if (publish) await transitionEvent(db(), people.owner, people.tenant, id, { action: "publish", version: 1 });
  return id;
}
const version = async (id: string) => (await getEvent(db(), people.owner, people.tenant, id)).version;
async function dates(id: string) {
  const info = await eventSeries(db(), people.owner, people.tenant, id);
  return info.series!.dates;
}
const starts = async (id: string) => (await dates(id)).map((date) => local(date.startsAt));
async function series(title: string, date: string, frequency: string, until: string, publish = false) {
  const id = await single(title, date, {}, publish);
  await repeatEvent(db(), people.owner, people.tenant, id, { version: await version(id), frequency, until });
  return id;
}

beforeAll(async () => {
  noNetwork();
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "series");
  const page = await getBioPage(db(), people.owner, people.tenant);
  const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Series Fields"),
    blocks: [{ type: "link", id: "link0001", hidden: false, tab: "home", label: "Watch", url: "https://example.org/watch", icon: null }] } });
  const file = randomUUID();
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  await withUser(db(), people.owner, async (tx) => tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb)`));
  await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: (await getBioPage(db(), people.owner, people.tenant)).version });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await fixture?.close(); });

describe("making an event repeat", () => {
  it("keeps the same wall clock time across a change of the clocks", async () => {
    for (const night of cal.clockChanges) {
      const days = [-7, 0, 7, 14].map((add) => addDays(night, add));
      const id = await series(`Clock change ${night}`, days[0], "weekly", days[3]);
      expect(await starts(id)).toEqual(days.map((date) => `${date} 10:00`));
      const list = await dates(id);
      const hours = [days[0], night].map((date) => 10 - Number(offsetOn(date).slice(0, 3)));
      expect(list.slice(0, 2).map((date) => new Date(date.startsAt).getUTCHours())).toEqual(hours);
      expect(hours[0]).not.toBe(hours[1]);
      const last = await getEvent(db(), people.owner, people.tenant, list[3].id);
      expect(local(last.endsAt)).toBe(`${days[3]} 11:30`);
    }
  });

  it("makes monthly dates by day of month, using the last day of a shorter month, and by weekday", async () => {
    // Across February, and across a month of 30 days. Each rule starts on a 31st.
    for (const [title, expected] of [["Month end", cal.februaryDates], ["Thirty days", cal.thirtyDates]] as const) {
      if (!expected.length) continue; // 28 February before a leap year: see event-series-calendar.ts
      const byDate = await series(title, expected[0], "monthly_date", expected[expected.length - 1]);
      expect((await starts(byDate)).map((start) => start.slice(0, 10))).toEqual(expected);
    }
    const second = await series("Second Sunday", day(cal.secondSunday), "monthly_weekday", cal.endOfMonth(3));
    for (const date of await dates(second)) {
      const at = new Date(date.startsAt);
      expect(at.getUTCDay()).toBe(0);
      expect(at.getUTCDate()).toBeGreaterThanOrEqual(8);
      expect(at.getUTCDate()).toBeLessThanOrEqual(14);
    }
    expect(await dates(second)).toHaveLength(4);
    const fortnight = await series("Fortnight", day(1), "biweekly", day(31));
    expect((await starts(fortnight)).map((start) => start.slice(5, 10))).toEqual([md(1), md(15), md(29)]);
  });

  it("makes nothing twice when the request is repeated, and refuses bad rules and other people", async () => {
    const id = await single("Retry", day(2));
    const input = { version: await version(id), frequency: "weekly", until: day(23) };
    expect((await repeatEvent(db(), people.owner, people.tenant, id, input)).created).toHaveLength(3);
    expect((await repeatEvent(db(), people.owner, people.tenant, id, input)).created).toHaveLength(0);
    expect(await dates(id)).toHaveLength(4);
    expect(await status(repeatEvent(db(), people.owner, people.tenant, id, { ...input, until: day(30) }))).toBe(409);
    const other = await single("Bad rule", day(2));
    const rule = { version: await version(other), frequency: "weekly" };
    expect(await status(repeatEvent(db(), people.owner, people.tenant, other, { ...rule, until: day(1) }))).toBe(400);
    expect(await status(repeatEvent(db(), people.owner, people.tenant, other, { ...rule, until: addDays(day(1), 12 * 366) }))).toBe(400);
    expect(await status(repeatEvent(db(), people.member, people.tenant, other, { ...rule, until: day(30) }))).toBe(404);
    expect(await status(repeatEvent(db(), people.outsider, people.tenant, other, { ...rule, until: day(30) }))).toBe(404);
    expect(await status(repeatEvent(db(), people.outsider, people.other, other, { ...rule, until: day(30) }))).toBe(404);
    expect(await status(eventSeries(db(), people.member, people.tenant, id))).toBe(404);
  });

  it("copies serving times to each date with nobody assigned", async () => {
    const id = await single("Served", day(3));
    const role = await changeVolunteerRoster(db(), people.owner, people.tenant, { action: "role", name: "Welcome team" }) as { id: string };
    await changeVolunteerRoster(db(), people.owner, people.tenant, { action: "slot", eventId: id, roleId: role.id, title: "Door", needed: 2,
      startsAt: at(day(3), "09:30"), endsAt: at(day(3), "11:30") });
    await repeatEvent(db(), people.owner, people.tenant, id, { version: await version(id), frequency: "weekly", until: day(24) });
    const { rows } = await fixture.admin.query("select s.starts_at, s.event_id from volunteer_slots s where s.tenant_id=$1 and s.title='Door' order by s.starts_at", [people.tenant]);
    expect(rows.map((row) => local(row.starts_at.toISOString()))).toEqual([3, 10, 17, 24].map((n) => `${day(n)} 09:30`));
    expect(rows.map((row) => row.event_id)).toEqual((await dates(id)).map((date) => date.id));
  });
});

describe("changing and cancelling", () => {
  it("carries only what changed to the following dates, says so first, and never overwrites a date changed on its own", async () => {
    const id = await series("Study night", day(1), "weekly", day(29));
    const list = await dates(id);
    // One date on its own: a different place.
    await saveEvent(db(), people.owner, people.tenant, list[3].id, { version: await version(list[3].id), ...body("Study night", day(22), { location: "The hall" }) });
    const pivot = await getEvent(db(), people.owner, people.tenant, list[2].id);
    // From the third date: an hour later, new title. Asking first writes nothing.
    const change = { version: pivot.version, scope: "following",
      ...body("Study evening", day(15), { startsAt: at(day(15), "11:00"), endsAt: at(day(15), "12:30") }) };
    const asked = await saveEventSeries(db(), people.owner, people.tenant, pivot.id, { ...change, preview: true });
    expect(asked).toMatchObject({ outcome: "preview", impact: { keeps: 1, answered: 0, serving: 0, cancels: [] } });
    expect(asked.outcome === "preview" && asked.impact.changes).toEqual([list[4].id]);
    expect((await getEvent(db(), people.owner, people.tenant, list[4].id)).title).toBe("Study night");
    const saved = await saveEventSeries(db(), people.owner, people.tenant, pivot.id, change);
    expect(saved.outcome).toBe("ok");
    // The series split at the third date; both halves are still one repeating event.
    const { rows } = await fixture.admin.query("select count(distinct series_id) as series, count(distinct series_root) as roots from events where tenant_id=$1 and series_root=(select series_root from events where id=$2)", [people.tenant, id]);
    expect(rows[0]).toEqual({ series: "2", roots: "1" });
    const after = await Promise.all((await dates(id)).map((date) => getEvent(db(), people.owner, people.tenant, date.id)));
    expect(after.map((event) => `${local(event.startsAt).slice(5)} ${event.title} ${event.location}`)).toEqual([
      `${md(1)} 10:00 Study night 12 Main Street`, `${md(8)} 10:00 Study night 12 Main Street`, `${md(15)} 11:00 Study evening 12 Main Street`,
      `${md(22)} 10:00 Study night The hall`, `${md(29)} 11:00 Study evening 12 Main Street`,
    ]);
    // A stale version changes nothing.
    expect(await status(saveEventSeries(db(), people.owner, people.tenant, pivot.id, { version: pivot.version, scope: "all", ...body("Late", day(15)) }))).toBe(409);
  });

  it("applies to all dates, moves the day, and shortens or lengthens the end date", async () => {
    const id = await series("Youth", day(1), "weekly", day(22));
    let pivot = await getEvent(db(), people.owner, people.tenant, id);
    await saveEventSeries(db(), people.owner, people.tenant, id, { version: pivot.version, scope: "all", ...body("Youth", day(2)) });
    expect((await starts(id)).map((at) => at.slice(5))).toEqual([2, 9, 16, 23].map((n) => `${md(n)} 10:00`));
    pivot = await getEvent(db(), people.owner, people.tenant, id);
    await saveEventSeries(db(), people.owner, people.tenant, id, { version: pivot.version, scope: "all", until: day(10), ...body("Youth", day(2)) });
    expect((await dates(id)).map((date) => date.status)).toEqual(["draft", "draft", "cancelled", "cancelled"]);
    pivot = await getEvent(db(), people.owner, people.tenant, id);
    const longer = await saveEventSeries(db(), people.owner, people.tenant, id, { version: pivot.version, scope: "all", until: day(30), ...body("Youth", day(2)) });
    // Cancelled dates stay cancelled; only the new one is made.
    expect(longer.outcome === "ok" && longer.created).toHaveLength(1);
    expect((await dates(id)).map((date) => `${local(date.startsAt).slice(5, 10)} ${date.status}`)).toEqual([
      `${md(2)} draft`, `${md(9)} draft`, `${md(16)} cancelled`, `${md(23)} cancelled`, `${md(30)} draft`]);
  });

  it("cancels one date, this and the following, or all", async () => {
    const id = await series("Choir", day(1), "weekly", day(29), true);
    const list = await dates(id);
    await transitionEvent(db(), people.owner, people.tenant, list[1].id, { action: "cancel", version: await version(list[1].id) });
    await transitionEventSeries(db(), people.owner, people.tenant, list[3].id, { action: "cancel", scope: "following", version: await version(list[3].id) });
    expect((await dates(id)).map((date) => date.status)).toEqual(["published", "cancelled", "published", "cancelled", "cancelled"]);
    await transitionEventSeries(db(), people.owner, people.tenant, id, { action: "cancel", scope: "all", version: await version(id) });
    expect((await dates(id)).every((date) => date.status === "cancelled")).toBe(true);
  });

  it("counts a series as one active event and publishes all its dates together", async () => {
    const count = async () => Number((await fixture.admin.query("select count(distinct coalesce(series_id,id)) from events where tenant_id=$1 and status='published'", [people.other])).rows[0].count);
    const id = randomUUID();
    await saveEvent(db(), people.outsider, people.other, id, { version: 0, ...body("Only one", day(1), { capacity: null }) });
    await repeatEvent(db(), people.outsider, people.other, id, { version: 1, frequency: "weekly", until: day(29) });
    vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
    try {
      const published = await transitionEventSeries(db(), people.outsider, people.other, id, { action: "publish", version: (await getEvent(db(), people.outsider, people.other, id)).version });
      expect((published as unknown as { changed: number }).changed).toBe(5);
      expect(await count()).toBe(1);
      const next = randomUUID();
      await saveEvent(db(), people.outsider, people.other, next, { version: 0, ...body("Second", day(4)) });
      expect(await status(transitionEvent(db(), people.outsider, people.other, next, { action: "publish", version: 1 }))).not.toBe(200);
    } finally { vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", ""); }
  });

  it("takes answers per date", async () => {
    const id = await series("Answers", day(1), "weekly", day(15), true);
    const community = randomUUID();
    await fixture.admin.query("insert into communities(tenant_id,id,name,slug,status) values($1,$2,'Series community',$3,'published')", [people.tenant, community, `series-${community.slice(0, 8)}`]);
    await fixture.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values($1,$2,$3,'contributor','active')", [people.tenant, community, people.member]);
    await setEventPlacement(db(), people.owner, people.tenant, id, community, true);
    const list = await dates(id);
    const answered = await rsvpEvent(db(), people.member, people.tenant, list[1].id, { state: "going", expectedVersion: 0 });
    expect(answered.outcome).toBe("ok");
    expect((await getEvent(db(), people.member, people.tenant, list[1].id)).rsvp).toBe("going");
    expect((await getEvent(db(), people.member, people.tenant, list[2].id)).rsvp).toBeNull();
    // All dates, when the person chooses it.
    expect(await transitionEventSeries(db(), people.member, people.tenant, id, { action: "rsvp", state: "going" })).toEqual({ answered: 3, full: 0 });
    expect((await getEvent(db(), people.member, people.tenant, list[2].id)).rsvp).toBe("going");
    expect(await status(transitionEventSeries(db(), people.outsider, people.tenant, id, { action: "rsvp", state: "going" }))).toBe(404);
    // Saving the whole series keeps the answer.
    const pivot = await getEvent(db(), people.owner, people.tenant, id);
    await saveEventSeries(db(), people.owner, people.tenant, id, { version: pivot.version, scope: "all", ...body("Answers again", day(1)) });
    expect((await getEvent(db(), people.member, people.tenant, list[1].id)).rsvp).toBe("going");
  });

  it("shows a listed series once on the public page, with its other dates", async () => {
    const id = await series("Public series", day(1), "weekly", day(15), true);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    const listed = (await publicMinistryEvents(db(), handle)).filter((event) => event.title === "Public series");
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ slug: page.slug, repeats: "weekly" });
    expect(listed[0].dates).toHaveLength(3);
    const second = await publicMinistryEvent(db(), handle, listed[0].dates![1].slug);
    expect(local(second!.startsAt).slice(5)).toBe(`${md(8)} 10:00`);
    // Answer every date at once; a cancelled date stays visible and is not answered.
    const list = await dates(id);
    await transitionEvent(db(), people.owner, people.tenant, list[2].id, { action: "cancel", version: await version(list[2].id) });
    await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going", all: true });
    const { rows } = await fixture.admin.query("select event_id from event_rsvps where user_id=$1 and state='going'", [people.outsider]);
    expect(rows.map((row) => row.event_id).sort()).toEqual([list[0].id, list[1].id].sort());
    expect((await publicMinistryEvent(db(), handle, page.slug!))!.dates!.map((date) => date.cancelled)).toEqual([false, false, true]);
  });

  it("makes at most 60 dates, up to a year ahead, and tops up without doubles when the series is opened", async () => {
    const fromNow = (add: number) => new Date(Date.now() + add * 86_400_000).toISOString().slice(0, 10);
    const id = await single("No end", fromNow(7));
    await repeatEvent(db(), people.owner, people.tenant, id, { version: await version(id), frequency: "weekly" });
    const count = async () => (await fixture.admin.query("select count(*)::int as rows, count(distinct series_date)::int as days, max(series_date) as last from events where series_id=(select series_id from events where id=$1)", [id])).rows[0];
    const made = await count();
    expect(made.rows).toBeGreaterThanOrEqual(52);
    expect(made.rows).toBeLessThanOrEqual(60);
    expect(made.days).toBe(made.rows);
    // Time passes: the last dates were never made. Opening the series makes them once.
    const series = (await fixture.admin.query("select series_id from events where id=$1", [id])).rows[0].series_id;
    await fixture.admin.query("delete from events where series_id=$1 and series_date > current_date + 300", [series]);
    await fixture.admin.query("update event_series set made_through = current_date + 300 where id=$1", [series]);
    await Promise.all([1, 2].map(() => transitionEventSeries(db(), people.owner, people.tenant, id, { action: "extend" })));
    const topped = await count();
    expect(topped.rows).toBe(made.rows);
    expect(topped.days).toBe(topped.rows);
    await extendAllSeries(db(), people.owner, people.tenant);
    expect((await count()).rows).toBe(made.rows);
  });


  it("says both how many dates were answered and how many are full when the date on screen is full", async () => {
    const id = await series("Small room", day(1), "weekly", day(15), true);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    const list = await dates(id);
    await fixture.admin.query("update events set capacity=1 where id=$1", [list[0].id]);
    await rsvpPublicEvent(db(), people.viewer, handle, page.slug!, { state: "going" });
    expect(await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going", all: true }))
      .toMatchObject({ outcome: "ok", answered: 2, full: 1, here: "full" });
  });

  it("tells a person which of their own answers are there before they answer all dates", async () => {
    const id = await series("Earlier answer", day(1), "weekly", day(15), true);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    const second = (await publicMinistryEvent(db(), handle, page.slug!))!.dates![1].slug;
    await rsvpPublicEvent(db(), people.admin, handle, second, { state: "not_going" });
    expect(await publicAnswers(db(), people.admin, handle, page.slug!)).toEqual([{ slug: second, state: "not_going" }]);
    expect(await publicAnswers(db(), people.outsider, handle, page.slug!)).toEqual([]);
  });

  it("recalculates monthly dates by the new weekday, shows them first, and never makes two in a month", async () => {
    const id = await series("Second Sunday moved", day(cal.secondSunday), "monthly_weekday", cal.endOfMonth(3));
    const pivot = await getEvent(db(), people.owner, people.tenant, id);
    const monday = cal.secondSunday + 1;
    const change = { version: pivot.version, scope: "all", ...body("Second Sunday moved", day(monday)) };
    const asked = await saveEventSeries(db(), people.owner, people.tenant, id, { ...change, preview: true });
    // The new dates are shown before anything is written: the same Monday of each month as the date that was moved.
    const shown = asked.outcome === "preview" ? asked.impact.moves : [];
    expect(shown).toHaveLength(3);
    await saveEventSeries(db(), people.owner, people.tenant, id, change);
    const nth = Math.floor((monday - 1) / 7);
    const newRule = (at: string) => { const day = new Date(at); return day.getUTCDay() === 1 && Math.floor((day.getUTCDate() - 1) / 7) === nth; };
    expect((await dates(id)).every((date) => newRule(date.startsAt))).toBe(true);
    const after = await getEvent(db(), people.owner, people.tenant, id);
    await saveEventSeries(db(), people.owner, people.tenant, id, { ...change, version: after.version, until: cal.endOfMonth(6) });
    const all = await dates(id);
    expect(all.map((date) => local(date.startsAt).slice(0, 7))).toEqual([0, 1, 2, 3, 4, 5, 6].map((add) => cal.month(add)));
    expect(all.every((date) => newRule(date.startsAt))).toBe(true);
  });

  it("makes no dates that are already over", async () => {
    const fromNow = (add: number) => new Date(Date.now() + add * 86_400_000).toISOString().slice(0, 10);
    const id = await single("Started long ago", fromNow(-30));
    await repeatEvent(db(), people.owner, people.tenant, id, { version: await version(id), frequency: "weekly", until: fromNow(30) });
    const { rows } = await fixture.admin.query("select count(*)::int as n from events where series_id=(select series_id from events where id=$1) and id<>$1 and ends_at <= now()", [id]);
    expect(rows[0].n).toBe(0);
    expect((await dates(id)).length).toBeGreaterThan(3);
  });

});

describe("closing the ministry and putting one date back", () => {
  it("tells guests about that date alone, so the other dates do not read as back", async () => {
    const id = await series("Sunday supper", day(8), "weekly", day(22), true);
    const page = await setEventPublicPage(db(), people.owner, people.tenant, id, { listed: true, online: false, showLocation: false });
    const [, second] = await dates(id);
    await rsvpPublicEvent(db(), people.outsider, handle, page.slug!, { state: "going", all: true });
    await fixture.admin.query("delete from event_notices");
    const { name } = (await fixture.admin.query("select name from workspaces where tenant_id = $1", [people.tenant])).rows[0];
    await closeMinistry(db(), people.owner, people.tenant, new Date(), { name });
    await keepMinistry(db(), people.owner, people.tenant, new Date());
    await restoreEventAfterClosing(db(), people.owner, people.tenant, second!.id);
    const told = (await eventFeed(db(), people.outsider)).filter((item) => item.kind !== "event_ministry_closing");
    expect(told).toContainEqual(expect.objectContaining({ kind: "event_cancelled", subject: "Sunday supper" }));
    expect(told.filter((item) => item.kind === "event_restored")).toEqual([expect.objectContaining({ subject: `Sunday supper, ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day(15)}T00:00:00Z`))}`, href: `/account/events/${people.tenant}/${second!.id}` })]);
  });
});
