import type { BioView } from "../lib/link-in-bio";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { handleProblem } from "../lib/link-in-bio";
import type { PublicEvent } from "../lib/public-ministry";
import { AccessError } from "./permissions";
import { eventsEnabled, shareWithSeries, withEventActor } from "./events";
import { myEventLink } from "./my-events";
import { withUser } from "./tenancy";

/**
 * The ministry's events on its public page. Owners and admins list an event (and say whether it is online) through `event_public_page_set`; visitors read only
 * what `ministry_public_events` returns for a published page: published, listed, not cancelled events. Nothing here sends anything or records a visitor.
 */
const uuid = z.uuid();
const switches = z.object({ listed: z.boolean(), online: z.boolean(), showLocation: z.boolean() }).strict();
/** All three at once, or `only` the switch a screen's person pressed: the others then stay as they are now, not as that screen last saw them. */
export const eventPublicPageInput = z.union([switches, z.object({ only: z.enum(["listed", "online", "showLocation"]), on: z.boolean() }).strict()]);
export type EventPublicPage = { listed: boolean; online: boolean; showLocation: boolean; slug: string | null };
type Outcome<T> = { outcome: "ok"; data: T } | { outcome: "not_found" };
const missing = () => new AccessError(404, message("Errors.communityNotFound"));

export async function getEventPublicPage(db: Database, user: string, tenantId: string, id: string): Promise<EventPublicPage> {
  if (!eventsEnabled()) throw missing();
  const tenant = uuid.safeParse(tenantId), event = uuid.safeParse(id);
  if (!tenant.success || !event.success) throw missing();
  const result = await withEventActor(db, user, tenant.data, async (tx) => (await tx.execute<{ result: Outcome<EventPublicPage> }>(
    sql`select public.event_public_page_state(${tenant.data}::uuid, ${event.data}::uuid) as result`)).rows[0].result);
  if (result.outcome !== "ok") throw missing();
  return result.data;
}

/** The same answer for many events of one ministry in one query. An event this person may not ask about is left out. */
export async function getEventPublicPages(db: Database, user: string, tenantId: string, ids: readonly string[]): Promise<Map<string, EventPublicPage>> {
  if (!eventsEnabled()) throw missing();
  const tenant = uuid.safeParse(tenantId), events = z.array(uuid).safeParse(ids);
  if (!tenant.success || !events.success) throw missing();
  const rows = await withEventActor(db, user, tenant.data, async (tx) => (await tx.execute<{ id: string; result: Outcome<EventPublicPage> }>(
    sql`select w.id, public.event_public_page_state(${tenant.data}::uuid, w.id::uuid) as result from jsonb_array_elements_text(${JSON.stringify(events.data)}::jsonb) as w(id)`)).rows);
  return new Map(rows.flatMap((row) => row.result.outcome === "ok" ? [[row.id, row.result.data] as const] : []));
}

export async function setEventPublicPage(db: Database, user: string, tenantId: string, id: string, raw: unknown): Promise<EventPublicPage> {
  if (!eventsEnabled()) throw missing();
  const input = eventPublicPageInput.parse(raw), tenant = uuid.safeParse(tenantId), event = uuid.safeParse(id);
  if (!tenant.success || !event.success) throw missing();
  const result = await withEventActor(db, user, tenant.data, async (tx) => {
    // Two presses at once take turns, so neither is merged over a state the other is just changing.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`event-page:${event.data}`}, 0))`);
    const now = (await tx.execute<{ result: Outcome<EventPublicPage> }>(sql`select public.event_public_page_state(${tenant.data}::uuid, ${event.data}::uuid) as result`)).rows[0].result;
    if (now.outcome !== "ok") return now;
    const next = "only" in input ? { ...now.data, [input.only]: input.on } : input;
    return (await tx.execute<{ result: Outcome<EventPublicPage> }>(
      sql`select public.event_public_page_set(${tenant.data}::uuid, ${event.data}::uuid, ${next.listed}, ${next.online}, ${next.showLocation}) as result`)).rows[0].result;
  });
  if (result.outcome !== "ok") throw missing();
  await shareWithSeries(db, user, tenant.data, event.data, "listing");
  return result.data;
}

type Listed = Omit<PublicEvent, "id"> & { listedAt?: string };
// `listedAt` is for a follower's activity feed only; the public page does not carry it.
// A visitor is told how many are going only from five: a smaller number can point at who. The exact count stays with the ministry.
const publicEvent = (listed: Listed): PublicEvent => {
  const event = { ...listed };
  delete event.listedAt;
  // Full or not is told (an answer says it anyway); the small number behind it is not.
  return { ...event, id: event.slug, full: event.capacity !== null && event.going !== null && event.going >= event.capacity, going: event.going !== null && event.going >= 5 ? event.going : null };
};

/** The upcoming public events of a published page (empty when the page, the module or the events are not there). */
export async function publicMinistryEvents(db: Database, handle: string, env: Record<string, string | undefined> = process.env): Promise<PublicEvent[]> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null) return [];
  const { rows: [row] } = await db.execute<{ events: Omit<PublicEvent, "id">[] | null }>(sql`select public.ministry_public_events(${handle}) as events`);
  return (row?.events ?? []).map(publicEvent);
}

/** The upcoming listed events of a page with the day each was first listed, for a follower's activity feed. */
export async function listedPublicEvents(db: Database, handle: string, env: Record<string, string | undefined> = process.env): Promise<{ slug: string; title: string; listedAt: string }[]> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null) return [];
  const { rows: [row] } = await db.execute<{ events: { slug: string; title: string; listedAt: string }[] | null }>(sql`select public.ministry_public_events(${handle}) as events`);
  return (row?.events ?? []).map(({ slug, title, listedAt }) => ({ slug, title, listedAt }));
}

/** One public event by slug, also after it ended; null when it is not listed. */
export async function publicMinistryEvent(db: Database, handle: string, slug: string, env: Record<string, string | undefined> = process.env): Promise<PublicEvent | null> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const { rows: [row] } = await db.execute<{ events: Omit<PublicEvent, "id">[] | null }>(sql`select public.ministry_public_events(${handle}, ${slug}) as events`);
  const event = row?.events?.[0];
  return event ? publicEvent(event) : null;
}

const rsvpInput = z.object({ state: z.enum(["going", "not_going", "waitlisted"]), all: z.boolean().optional() }).strict()
  // A waiting list is per date.
  .refine((input) => !(input.all && input.state === "waitlisted"));
/**
 * A signed-in visitor answers Going or Not going to a listed public event: only their own row, capacity checked under the event lock in the database
 * (`event_public_rsvp`), no membership, contact, consent or message is created. Anything not open to visitors answers the same 404 as an unknown event.
 */
export async function rsvpPublicEvent(db: Database, user: string, handle: string, slug: string, raw: unknown) {
  const { state, all } = rsvpInput.parse(raw);
  if (!eventsEnabled() || handleProblem(handle) !== null) throw missing();
  // "All dates" answers each listed date of a repeating event still to come, each under the same rules, earliest first.
  const others = all ? (await publicMinistryEvent(db, handle, slug))?.dates?.filter((date) => !date.cancelled).map((date) => date.slug) : undefined;
  const slugs = others?.includes(slug) ? others : [slug];
  const results = await withUser(db, user, async (tx) => {
    const answers: ({ outcome: "ok"; rsvp: "going" | "not_going" | "waitlisted" } | { outcome: "full" | "open" | "not_found" })[] = [];
    for (const date of slugs) answers.push((await tx.execute<{ result: (typeof answers)[number] }>(sql`select public.event_public_rsvp(${handle}, ${date}, ${state}) as result`)).rows[0].result);
    return answers;
  });
  const here = results[slugs.indexOf(slug)];
  if (here.outcome === "not_found") throw missing();
  if (results.length === 1) return here;
  // All dates: how many took the answer and how many were full, whatever the date on screen did.
  const answered = results.filter((answer) => answer.outcome === "ok").length, full = results.filter((answer) => answer.outcome === "full").length;
  return { outcome: answered ? "ok" as const : "full" as const, rsvp: state, answered, full, here: here.outcome };
}

/** A signed-in visitor's own answers: a single event's one, or those on a series' listed dates, so they are told before an answer for all dates replaces one. */
export async function publicAnswers(db: Database, user: string, handle: string, slug: string): Promise<{ slug: string; state: string }[]> {
  if (!eventsEnabled() || handleProblem(handle) !== null) throw missing();
  return withUser(db, user, async (tx) => (await tx.execute<{ answers: { slug: string; state: string }[] }>(sql`select public.event_public_answers(${handle}, ${slug}) as answers`)).rows[0].answers);
}

export type CancelledPublicEvent = { slug: string; title: string; startsAt: string; endsAt: string; timeZone: string; online: boolean; location: string | null; message: string | null };
/** A listed event that was cancelled: its page stays, with the ministry's message. */
export async function cancelledPublicEvent(db: Database, handle: string, slug: string, env: Record<string, string | undefined> = process.env): Promise<CancelledPublicEvent | null> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const { rows: [row] } = await db.execute<{ event: CancelledPublicEvent | null }>(sql`select public.ministry_public_cancelled_event(${handle}, ${slug}) as event`);
  return row?.event ?? null;
}

/** The join link a signed-in visitor gets for a listed online event: only while they are Going, and only from its window. The page's source never holds it. */
export async function publicEventLink(db: Database, user: string, handle: string, slug: string) {
  if (!eventsEnabled() || handleProblem(handle) !== null) throw missing();
  const { rows: [row] } = await db.execute<{ ref: { tenantId: string; eventId: string } | null }>(sql`select public.ministry_public_event_ref(${handle}, ${slug}) as ref`);
  if (!row?.ref) throw missing();
  return myEventLink(db, user, row.ref.tenantId, row.ref.eventId);
}

// Listed event slugs take precedence. Older links used the visible bio block ID.
export function publishedEventLink(view: BioView | null, slug: string) {
  if (!eventsEnabled()) return null;
  const block = view?.tabs.flatMap(tab => tab.blocks).find(item => item.id === slug);
  return block?.type === "event" ? block.url : null;
}
