import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { bioPages } from "../db/schema";
import type { EventItem } from "../lib/event-view";
import { listMyRegistrations } from "./my-events";
import type { PersonalEvent } from "./personal-events";
import { getEventPublicPages } from "./public-events";
import { withTenant, withUser } from "./tenancy";

/** How the person can answer from their own Events list: the community RSVP, the event's public page, or not at all. */
export type RsvpWay = { kind: "community" } | { kind: "public"; handle: string; slug: string } | null;
export type AnswerableEvent = PersonalEvent & { way: RsvpWay };

const publicWay = (path: string | null): RsvpWay => {
  const found = /^\/l\/([^/]+)\/events\/([^/]+)$/.exec(path ?? "");
  return found ? { kind: "public", handle: found[1]!, slug: found[2]! } : null;
};

/**
 * The community RSVP takes an answer only from someone a community admits to the event (`events_sources`), asked here by event id
 * (`events_answerable`, one query per ministry). Managers also see events they are not admitted to: those answer through the event's public page when
 * it is listed, and not at all when it is not. Public registrations answer where they were made.
 */
export async function withRsvpWays(db: Database, userId: string, rows: PersonalEvent[]): Promise<AnswerableEvent[]> {
  if (!rows.length) return [];
  const ids = new Map<string, string[]>();
  for (const row of rows) if (row.member) ids.set(row.tenantId, [...(ids.get(row.tenantId) ?? []), row.event.id]);
  const admitted = new Set((await Promise.all([...ids].map(async ([tenantId, events]) => {
    const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ found: string[] }>(sql`select public.events_answerable(${tenantId}::uuid, array[${sql.join(events.map((id) => sql`${id}::uuid`), sql`, `)}]) as found`));
    return row?.found ?? [];
  }))).flat());
  // The rest answer through the event's public page: looked up once per ministry, never once per event.
  const rest = new Map<string, string[]>();
  for (const row of rows) if (row.member && !admitted.has(row.event.id)) rest.set(row.tenantId, [...(rest.get(row.tenantId) ?? []), row.event.id]);
  const listed = new Map<string, RsvpWay>();
  for (const [tenantId, events] of rest) {
    const pages = await getEventPublicPages(db, userId, tenantId, events).catch(() => null);
    const slugs = [...(pages ?? [])].filter(([, page]) => page.listed && page.slug);
    if (!slugs.length) continue;
    const [bio] = await withTenant(db, userId, tenantId, "bio:manage", (tx, tenant) => tx.select({ handle: bioPages.handle, status: bioPages.status }).from(bioPages).where(eq(bioPages.tenantId, tenant))).catch(() => []);
    if (bio?.status !== "published") continue;
    for (const [id, page] of slugs) listed.set(id, { kind: "public", handle: bio.handle, slug: page.slug! });
  }
  return rows.map((row): AnswerableEvent => {
    if (!row.member) return { ...row, way: publicWay(row.href) };
    return { ...row, way: admitted.has(row.event.id) ? { kind: "community" } : listed.get(row.event.id) ?? null };
  });
}

/**
 * The same check for a ministry's events read as its member (the community's Events tab and event page). A public-page answer is a registration, so it is
 * put back on the event for the screen to show; `registered` says the shown answer came from there.
 */
export async function withMemberRsvpWays(db: Database, userId: string, tenantId: string, events: readonly EventItem[]): Promise<{ event: EventItem; way: RsvpWay; registered: boolean }[]> {
  if (!events.length) return [];
  const rows = await withRsvpWays(db, userId, events.map((event) => ({ event, tenantId, slug: "", href: null, member: true })));
  const mine = new Map((await listMyRegistrations(db, userId)).filter((row) => row.tenantId === tenantId).map((row) => [row.eventId, row.rsvp]));
  return rows.map(({ event, way }) => {
    const answer = event.rsvp ? null : (mine.get(event.id) ?? null) as EventItem["rsvp"];
    return { way, registered: answer !== null, event: answer ? { ...event, rsvp: answer } : event };
  });
}
