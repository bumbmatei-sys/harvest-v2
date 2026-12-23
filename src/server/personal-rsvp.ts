import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { bioPages, communities, communityMemberships } from "../db/schema";
import type { EventItem } from "../lib/event-view";
import { listMyRegistrations } from "./my-events";
import type { PersonalEvent } from "./personal-events";
import { getEventPublicPage } from "./public-events";
import { withTenant, withUser } from "./tenancy";
import { getWorkspace } from "./workspaces";

/** How the person can answer from their own Events list: the community RSVP, the event's public page, or not at all. */
export type RsvpWay = { kind: "community" } | { kind: "public"; handle: string; slug: string } | null;
export type AnswerableEvent = PersonalEvent & { way: RsvpWay };

const publicWay = (path: string | null): RsvpWay => {
  const found = /^\/l\/([^/]+)\/events\/([^/]+)$/.exec(path ?? "");
  return found ? { kind: "public", handle: found[1]!, slug: found[2]! } : null;
};

/**
 * The community RSVP takes an answer only from someone a community admits to the event (`events_sources`). A ministry's owners and admins also see its
 * events that are in no community of theirs, so for them each is checked (the member search, which lists only events they are admitted to); otherwise
 * they answer through the event's public page when it is listed, and not at all when it is not. Public registrations answer where they were made.
 */
export async function withRsvpWays(db: Database, userId: string, rows: PersonalEvent[]): Promise<AnswerableEvent[]> {
  if (!rows.length) return [];
  const joined = await withUser(db, userId, (tx) => tx.select({ tenantId: communities.tenantId, slug: communities.slug }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published"))));
  const roles = new Map<string, Promise<boolean>>();
  const manages = (tenantId: string) => {
    if (!roles.has(tenantId)) roles.set(tenantId, getWorkspace(db, userId, tenantId).then((workspace) => workspace.role === "owner" || workspace.role === "admin", () => false));
    return roles.get(tenantId)!;
  };
  const admitted = async (tenantId: string, eventId: string, title: string) => {
    const needle = title.trim().slice(0, 80).trim();
    if (needle.length < 2) return false;
    for (const { slug } of joined.filter((community) => community.tenantId === tenantId)) {
      const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ found: { id: string }[] }>(sql`select public.community_search_events(${slug}, ${needle}) as found`));
      if (row?.found.some((item) => item.id === eventId)) return true;
    }
    return false;
  };
  const listedPage = async (tenantId: string, eventId: string): Promise<RsvpWay> => {
    const page = await getEventPublicPage(db, userId, tenantId, eventId).catch(() => null);
    if (!page?.listed || !page.slug) return null;
    const [bio] = await withTenant(db, userId, tenantId, "bio:manage", (tx, tenant) => tx.select({ handle: bioPages.handle, status: bioPages.status }).from(bioPages).where(eq(bioPages.tenantId, tenant))).catch(() => []);
    return bio?.status === "published" ? { kind: "public", handle: bio.handle, slug: page.slug } : null;
  };
  return Promise.all(rows.map(async (row): Promise<AnswerableEvent> => {
    const { event, tenantId } = row;
    if (!row.member) return { ...row, way: publicWay(row.href) };
    if (!(await manages(tenantId)) || await admitted(tenantId, event.id, event.title)) return { ...row, way: { kind: "community" } };
    return { ...row, way: await listedPage(tenantId, event.id) };
  }));
}

/**
 * The same check for a ministry's events read as its member (the community's Events tab and event page). A public-page answer is a registration, not the
 * community RSVP, so it is put back on the event for the screen to show.
 */
export async function withMemberRsvpWays(db: Database, userId: string, tenantId: string, events: readonly EventItem[]): Promise<{ event: EventItem; way: RsvpWay }[]> {
  if (!events.length) return [];
  const rows = await withRsvpWays(db, userId, events.map((event) => ({ event, tenantId, slug: "", href: null, member: true })));
  if (!rows.some((row) => row.way?.kind === "public")) return rows.map(({ event, way }) => ({ event, way }));
  const mine = new Map((await listMyRegistrations(db, userId)).filter((row) => row.tenantId === tenantId).map((row) => [row.eventId, row.rsvp]));
  return rows.map(({ event, way }) => ({ way, event: way?.kind === "public" && !event.rsvp ? { ...event, rsvp: (mine.get(event.id) ?? null) as EventItem["rsvp"] } : event }));
}
