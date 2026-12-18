import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { handleProblem } from "../lib/link-in-bio";
import type { PublicEvent } from "../lib/public-ministry";
import { AccessError } from "./permissions";
import { eventsEnabled, getEvent, rsvpEvent, withEventActor } from "./events";

/**
 * The ministry's events on its public page. Owners and admins list an event (and say whether it is online) through `event_public_page_set`; visitors read only
 * what `ministry_public_events` returns for a published page: published, listed, not cancelled events. Nothing here sends anything or records a visitor.
 */
const uuid = z.uuid();
export const eventPublicPageInput = z.object({ listed: z.boolean(), online: z.boolean() }).strict();
export type EventPublicPage = { listed: boolean; online: boolean; slug: string | null };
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

export async function setEventPublicPage(db: Database, user: string, tenantId: string, id: string, raw: unknown): Promise<EventPublicPage> {
  if (!eventsEnabled()) throw missing();
  const input = eventPublicPageInput.parse(raw), tenant = uuid.safeParse(tenantId), event = uuid.safeParse(id);
  if (!tenant.success || !event.success) throw missing();
  const result = await withEventActor(db, user, tenant.data, async (tx) => (await tx.execute<{ result: Outcome<EventPublicPage> }>(
    sql`select public.event_public_page_set(${tenant.data}::uuid, ${event.data}::uuid, ${input.listed}, ${input.online}) as result`)).rows[0].result);
  if (result.outcome !== "ok") throw missing();
  return result.data;
}

/** The upcoming public events of a published page (empty when the page, the module or the events are not there). */
export async function publicMinistryEvents(db: Database, handle: string, env: Record<string, string | undefined> = process.env): Promise<PublicEvent[]> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null) return [];
  const { rows: [row] } = await db.execute<{ events: Omit<PublicEvent, "id">[] | null }>(sql`select public.ministry_public_events(${handle}) as events`);
  return (row?.events ?? []).map((event) => ({ ...event, id: event.slug }));
}

/** One public event by slug, also after it ended; null when it is not listed. */
export async function publicMinistryEvent(db: Database, handle: string, slug: string, env: Record<string, string | undefined> = process.env): Promise<PublicEvent | null> {
  if (!eventsEnabled(env) || handleProblem(handle) !== null || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return null;
  const { rows: [row] } = await db.execute<{ events: Omit<PublicEvent, "id">[] | null }>(sql`select public.ministry_public_events(${handle}, ${slug}) as events`);
  const event = row?.events?.[0];
  return event ? { ...event, id: event.slug } : null;
}

const rsvpInput = z.object({ state: z.enum(["going", "not_going"]) }).strict();
/**
 * A signed-in visitor answers Going or Not going to a listed public event through the existing RSVP rules (membership and capacity). A visitor who is not
 * admitted to the event gets the same 404 as an unknown event. No message is sent.
 */
export async function rsvpPublicEvent(db: Database, user: string, handle: string, slug: string, raw: unknown) {
  const { state } = rsvpInput.parse(raw);
  const target = eventsEnabled() && handleProblem(handle) === null
    ? (await db.execute<{ ref: { tenantId: string; eventId: string } | null }>(sql`select public.ministry_public_event_ref(${handle}, ${slug}) as ref`)).rows[0]?.ref : null;
  if (!target) throw missing();
  const current = await getEvent(db, user, target.tenantId, target.eventId);
  const result = await rsvpEvent(db, user, target.tenantId, target.eventId, { state, expectedVersion: current.rsvpVersion });
  return result.outcome === "full" ? { outcome: "full" as const } : { outcome: "ok" as const, rsvp: result.event.rsvp };
}
