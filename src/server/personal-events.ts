import "server-only";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import { communities, communityMemberships } from "../db/schema";
import type { EventItem } from "../lib/event-view";
import { personalNoticeCommunities } from "../lib/personal-home";
import { eventsEnabled } from "./events-mode";
import { listEvents } from "./events";
import { upcomingRange } from "./event-page";
import { withUser } from "./tenancy";

export type PersonalEvent = { event: EventItem; slug: string };

/**
 * The personal Home's "Coming up" (FA-8): the soonest published event the person can see in the ministries of their joined communities, read through
 * each ministry's own member event list (the community Events tab's read), at most `personalNoticeCommunities` ministries. The event opens under a
 * joined community of that ministry, where the event page applies its own visibility. Null when nothing is coming up; a ministry that refuses adds
 * nothing. `undefined` when Events are switched off (the block is left out).
 */
export async function nextPersonalEvent(db: Database, userId: string, now: number): Promise<PersonalEvent | null | undefined> {
  if (!eventsEnabled()) return undefined;
  const joined = await withUser(db, userId, (tx) => tx.select({ tenantId: communities.tenantId, slug: communities.slug }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .orderBy(communities.name));
  const tenants = new Map<string, string>();
  for (const row of joined) if (!tenants.has(row.tenantId)) tenants.set(row.tenantId, row.slug);
  const lists = await Promise.all([...tenants].slice(0, personalNoticeCommunities).map(async ([tenantId, slug]) => {
    try { return ((await listEvents(db, userId, tenantId, upcomingRange(now))) as EventItem[]).map((event) => ({ event, slug })); } catch { return []; }
  }));
  const upcoming = lists.flat().filter(({ event }) => event.status === "published" && Date.parse(event.endsAt) > now)
    .sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt));
  return upcoming[0] ?? null;
}
