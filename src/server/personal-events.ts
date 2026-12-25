import "server-only";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { communities, communityMemberships } from "../db/schema";
import type { EventItem } from "../lib/event-view";
import { personalNoticeCommunities } from "../lib/personal-home";
import { eventsEnabled } from "./events-mode";
import { listEvents } from "./events";
import { listMyRegistrations } from "./my-events";
import { upcomingRange } from "./event-page";
import { withUser } from "./tenancy";

/** `href` is the page that shows the event; `member` is false for one the person reached only through its public page (no in-list RSVP there). */
export type PersonalEvent = { event: EventItem; slug: string; tenantId: string; href: string | null; member: boolean };

/** Every published event the person can see in the ministries of their joined communities in a time range (at most `personalNoticeCommunities` ministries), read through each ministry's own member event list. `undefined` when Events are off. */
const kept = (rsvp: string | null) => rsvp === "going" || rsvp === "maybe" || rsvp === "waitlisted";

export async function listPersonalEvents(db: Database, userId: string, range: { from: string; to: string }): Promise<PersonalEvent[] | undefined> {
  if (!eventsEnabled()) return undefined;
  const joined = await withUser(db, userId, (tx) => tx.select({ tenantId: communities.tenantId, slug: communities.slug }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .orderBy(communities.name));
  const tenants = new Map<string, string>();
  for (const row of joined) if (!tenants.has(row.tenantId)) tenants.set(row.tenantId, row.slug);
  const lists = await Promise.all([...tenants].slice(0, personalNoticeCommunities).map(async ([tenantId, slug]) => {
    try { return ((await listEvents(db, userId, tenantId, range)) as EventItem[]).map((event) => ({ event, slug, tenantId, href: `/communities/${encodeURIComponent(slug)}/events/${event.id}`, member: true })); } catch { return []; }
  }));
  // A cancelled event stays in the list of someone who had answered it.
  return lists.flat().filter(({ event }) => event.status === "published" || (event.status === "cancelled" && kept(event.rsvp)));
}

/**
 * The same, plus the person's own registrations that no joined community's list shows (a public registration, or a ministry past the limit): every
 * event they answered going, maybe or waitlisted to. A registration that fails to read adds nothing.
 */
export async function listPersonalEventsWithMine(db: Database, userId: string, range: { from: string; to: string }): Promise<PersonalEvent[] | undefined> {
  const [listed, mine] = await Promise.all([listPersonalEvents(db, userId, range), listMyRegistrations(db, userId).catch(() => [])]);
  if (!listed) return undefined;
  const shown = new Set(listed.map(({ tenantId, event }) => `${tenantId}:${event.id}`));
  const [from, to] = [Date.parse(range.from), Date.parse(range.to)];
  const others = mine.filter((row) => !shown.has(`${row.tenantId}:${row.eventId}`) && Date.parse(row.endsAt) >= from && Date.parse(row.startsAt) <= to)
    .map((row): PersonalEvent => ({ tenantId: row.tenantId, slug: row.communitySlug ?? "", href: row.href, member: false, event: {
      id: row.eventId, title: row.title, description: row.description, timeZone: row.timeZone, status: row.status, version: row.version, location: row.location,
      startsAt: new Date(row.startsAt).toISOString(), endsAt: new Date(row.endsAt).toISOString(), updatedAt: new Date(row.updatedAt).toISOString(),
      capacity: null, available: null, rsvp: row.rsvp, rsvpVersion: 0, canClaimSeat: false, reminderMinutes: row.reminderMinutes } }));
  // A ministry's own list shows no answer given on the event's public page: the person's registration fills it in.
  const answers = new Map(mine.map((row) => [`${row.tenantId}:${row.eventId}`, row.rsvp]));
  // A ministry's list carries no answer for a cancelled public registration: such an event comes from the person's own rows.
  return [...listed.map((row) => (row.event.rsvp ? row : { ...row, event: { ...row.event, rsvp: answers.get(`${row.tenantId}:${row.event.id}`) ?? null } })), ...others];
}

/**
 * The personal Home's "Coming up" (FA-8): the soonest published event the person can see in the ministries of their joined communities, read through
 * each ministry's own member event list (the community Events tab's read), at most `personalNoticeCommunities` ministries. The event opens under a
 * joined community of that ministry, where the event page applies its own visibility. Null when nothing is coming up; a ministry that refuses adds
 * nothing. `undefined` when Events are switched off (the block is left out).
 */
export async function nextPersonalEvent(db: Database, userId: string, now: number): Promise<PersonalEvent | null | undefined> {
  const all = await listPersonalEvents(db, userId, upcomingRange(now));
  if (!all) return undefined;
  return all.filter(({ event }) => event.status === "published" && Date.parse(event.endsAt) > now).sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))[0] ?? null;
}

/** The free app's Events tab: Upcoming (not over yet), Going (upcoming with my RSVP "going") and Past (the last 99 days, newest first). */
export type PersonalEventView = "upcoming" | "going" | "past";
export const personalEventViews: readonly PersonalEventView[] = ["upcoming", "going", "past"];
export const parseEventView = (raw: string | undefined): PersonalEventView => personalEventViews.find((view) => view === raw) ?? "upcoming";
export async function personalEventList(db: Database, userId: string, view: PersonalEventView, now: number): Promise<PersonalEvent[] | undefined> {
  const range = view === "past" ? { from: new Date(now - 99 * 86_400_000).toISOString(), to: new Date(now).toISOString() } : upcomingRange(now);
  const all = await listPersonalEventsWithMine(db, userId, range);
  if (!all) return undefined;
  const start = (row: PersonalEvent) => Date.parse(row.event.startsAt);
  if (view === "past") return all.filter(({ event }) => Date.parse(event.endsAt) <= now).sort((a, b) => start(b) - start(a));
  return all.filter(({ event }) => Date.parse(event.endsAt) > now && (view === "upcoming" || event.rsvp === "going")).sort((a, b) => start(a) - start(b));
}

/** The event a note was written about, while the person can still see it: its title and page. Null once it is gone or out of the 99 days either side. */
export async function noteEventSource(db: Database, userId: string, eventId: string, now = Date.now()): Promise<{ title: string; href: string } | null> {
  const range = { from: new Date(now - 99 * 86_400_000).toISOString(), to: new Date(now + 99 * 86_400_000).toISOString() };
  const found = (await listPersonalEventsWithMine(db, userId, range).catch(() => undefined))?.find(({ event }) => event.id === eventId);
  return found?.href ? { title: found.event.title, href: found.href } : null;
}
