import "server-only";

import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communities } from "../db/schema";
import { autoCloseLiveEvents, communityLiveEnabled, listLiveEvents, type LiveEventRecord } from "./community-live";
import { communityLiveControlEnabled, getLiveControlRoom } from "./community-live-control";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { message } from "../i18n/messages";

export type MinistryLiveCommunity = { id: string; slug: string; name: string; /** The control room (chat moderation rights) opens for this person. */ controlRoom: boolean };
export type MinistryLiveEvent = LiveEventRecord & { communitySlug: string; communityName: string; viewers: number | null };
async function inGroups<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let at = 0; at < items.length; at += size) results.push(...await Promise.all(items.slice(at, at + size).map(run)));
  return results;
}

/** The ministry's Livestream page: every community here whose livestreams this person manages, with their streams. Streams past their limit end first. */
export async function listMinistryLive(db: Database, userId: string, workspace: string): Promise<{ communities: MinistryLiveCommunity[]; events: MinistryLiveEvent[] }> {
  if (!communityLiveEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const tenant = z.uuid().parse(workspace);
  const mine = await withTenant(db, userId, tenant, "communities:manage", (tx, tenantId) =>
    tx.select({ id: communities.id, slug: communities.slug, name: communities.name, manages: sql<boolean>`public.community_live_can_manage(${tenantId}::uuid, ${communities.id})` })
      .from(communities).where(eq(communities.tenantId, tenantId)).orderBy(desc(communities.createdAt), desc(communities.id)));
  const managed: MinistryLiveCommunity[] = mine.filter((item) => item.manages).map(({ id, slug, name }) => ({ id, slug, name, controlRoom: false }));
  // A few communities at a time: each takes its own reads, and a ministry may have many.
  const lists = await inGroups(managed, 4, async (community) => {
    await autoCloseLiveEvents(db, userId, community.slug);
    const events = await listLiveEvents(db, userId, community.slug);
    // Someone may run a stream without moderating its community (a collaborator who manages Communities): the control room stays shut to them.
    const controlRoom = communityLiveControlEnabled() && await getLiveControlRoom(db, userId, community.slug).then(() => true, (error: unknown) => { if (error instanceof AccessError) return false; throw error; });
    Object.assign(community, { controlRoom });
    return Promise.all(events.map(async (event): Promise<MinistryLiveEvent> => ({ ...event, communitySlug: community.slug, communityName: community.name,
      viewers: event.state === "live" && controlRoom ? (await getLiveControlRoom(db, userId, community.slug, event.id)).selectedEvent?.viewerCount ?? null : null })));
  });
  return { communities: managed, events: lists.flat().toSorted((a, b) => a.scheduled_start.localeCompare(b.scheduled_start)) };
}
