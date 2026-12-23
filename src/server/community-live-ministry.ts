import "server-only";

import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communities } from "../db/schema";
import { autoCloseLiveEvents, communityLiveEnabled, listLiveEvents, type LiveEventRecord } from "./community-live";
import { communityLiveControlEnabled, getLiveControlRoom } from "./community-live-control";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { message } from "../i18n/messages";

export type MinistryLiveCommunity = { id: string; slug: string; name: string };
export type MinistryLiveEvent = LiveEventRecord & { communitySlug: string; communityName: string; viewers: number | null };
/** The newest communities looked through for the ministry's Livestream page. */
export const ministryLiveCommunities = 25;

/** The ministry's Livestream page: every community here whose livestreams this person manages, with their streams. Streams past their limit end first. */
export async function listMinistryLive(db: Database, userId: string, workspace: string): Promise<{ communities: MinistryLiveCommunity[]; events: MinistryLiveEvent[] }> {
  if (!communityLiveEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const tenant = z.uuid().parse(workspace);
  const mine = await withTenant(db, userId, tenant, "communities:manage", (tx, tenantId) =>
    tx.select({ id: communities.id, slug: communities.slug, name: communities.name, manages: sql<boolean>`public.community_live_can_manage(${tenantId}::uuid, ${communities.id})` })
      .from(communities).where(eq(communities.tenantId, tenantId)).orderBy(communities.createdAt).limit(ministryLiveCommunities));
  const managed = mine.filter((item) => item.manages).map(({ id, slug, name }) => ({ id, slug, name }));
  const lists = await Promise.all(managed.map(async (community) => {
    await autoCloseLiveEvents(db, userId, community.slug);
    const events = await listLiveEvents(db, userId, community.slug);
    return Promise.all(events.map(async (event): Promise<MinistryLiveEvent> => ({ ...event, communitySlug: community.slug, communityName: community.name,
      viewers: event.state === "live" && communityLiveControlEnabled() ? (await getLiveControlRoom(db, userId, community.slug, event.id)).selectedEvent?.viewerCount ?? null : null })));
  }));
  return { communities: managed, events: lists.flat().toSorted((a, b) => a.scheduled_start.localeCompare(b.scheduled_start)) };
}
