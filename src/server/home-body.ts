import { and, eq, sql } from "drizzle-orm";
import { communities, communityMemberships } from "../db/schema";
import { eventsEnabled, listEvents } from "./events";
import { chatUnreadTotal } from "../lib/chat-view";
import { chatState, communityChatEnabled } from "./community-chat";
import { withUser } from "./tenancy";
import type { Database } from "../db/client";
import { listPinnedDocs, type FavoriteLink } from "./docs";
import { AccessError } from "./permissions";
import { inboxSidebar } from "./social/inbox-read";
import { listCampaigns } from "./campaigns";
import { withTenant } from "./tenancy";

/**
 * The ministry Home body's own reads (UI rework R2). Each one checks the member's permission for its module and answers `null` when the member may
 * not read it (or the module is off), so the Home shows only what they can open. Nothing here writes.
 */
/** A project of the Projects screen: `done`/`total` is its completed and live non-milestone task counts, `tasks` its task count. */
export type HomeProject = { id: string; name: string; done: number; total: number; tasks: number };
/** `messages.source` is where the Messages card opens: the social inbox when the member can read it, else the communities' messages. */
export type MinistryHomeBody = { followUps: number | null; messages: { count: number; source: "social" | "community" } | null; upcomingEvents: number | null; projects: HomeProject[] | null; pinned: FavoriteLink[] | null };

/** A read the member may not make (or a module that is off) answers null; every other failure is thrown, never swallowed. */
const orNull = async <T,>(run: () => Promise<T>): Promise<T | null> => {
  try { return await run(); } catch (error) { if (error instanceof AccessError || (error as { status?: number })?.status) return null; throw error; }
};

/** Open follow-up cases assigned to this member (assigned or attempted). */
export function myFollowUpCount(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, workspace, "followup:work", async (tx, tenantId) => {
    const { rows: [row] } = await tx.execute<{ n: number }>(sql`select count(*)::int as n from public.followup_cases
      where tenant_id = ${tenantId}::uuid and assignee_id = ${userId} and state in ('assigned', 'attempted')`);
    return row?.n ?? 0;
  });
}

/** Unread conversations in the ministry's connected social inbox, when the member may read it. */
export async function socialUnreadCount(db: Database, userId: string, workspace: string) {
  return (await inboxSidebar(db, userId, workspace)).folders.unread;
}

/** At most this many of the member's communities are read for unread chat (one read each). */
export const communityUnreadLimit = 10;

/** Unread chat (channels that are not muted) and direct-message conversations in the ministry's communities the member belongs to. Reads only what they may read. */
export async function communityUnreadCount(db: Database, userId: string, workspace: string) {
  if (!communityChatEnabled()) return null;
  const joined = await withUser(db, userId, (tx) => tx.select({ slug: communities.slug }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.tenantId, workspace), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .limit(communityUnreadLimit));
  let total = 0;
  for (const { slug } of joined) {
    const state = await chatState(db, userId, slug).catch(() => null);
    if (!state || "notModified" in state) continue;
    total += chatUnreadTotal(state.channels ?? []) + (state.dm?.unreadConversations ?? 0);
  }
  return total;
}

/** Messages unread: community chat and DMs plus the social inbox, each only where the member may read it; null when they may read neither. The link goes to the social inbox when it is readable, else to the communities. */
export async function unreadMessages(db: Database, userId: string, workspace: string): Promise<{ count: number; source: "social" | "community" } | null> {
  const [social, community] = await Promise.all([orNull(() => socialUnreadCount(db, userId, workspace)), orNull(() => communityUnreadCount(db, userId, workspace))]);
  if (social === null && community === null) return null;
  return { count: (social ?? 0) + (community ?? 0), source: social !== null ? "social" : "community" };
}

/**
 * Published events that have not started, from the same list the Events screen reads (`listEvents`): published, starting from now, for members who may read
 * communities. The list allows a window of 100 days and 100 events, so this counts the next 99 days (at most 100); the dashboard chart lists five at most.
 */
export async function upcomingEventCount(db: Database, userId: string, workspace: string, now = new Date()) {
  if (!eventsEnabled()) return null;
  const permitted = await withTenant(db, userId, workspace, "communities:read", async () => true);
  if (!permitted) return null;
  const list = await listEvents(db, userId, workspace, { from: now.toISOString(), to: new Date(now.getTime() + 99 * 86_400_000).toISOString() }) as { status: string; startsAt: string }[];
  return list.filter((event) => event.status === "published" && Date.parse(event.startsAt) >= now.getTime()).length;
}

export async function ministryHomeBody(db: Database, userId: string, workspace: string): Promise<MinistryHomeBody> {
  const [followUps, messages, upcomingEvents, projects, pinned] = await Promise.all([
    orNull(() => myFollowUpCount(db, userId, workspace)),
    unreadMessages(db, userId, workspace),
    orNull(() => upcomingEventCount(db, userId, workspace)),
    orNull(async () => (await listCampaigns(db, userId, workspace, 1, { ongoing: true })).campaigns
      .map(({ id, name, taskProgress, tasks }) => ({ id, name, tasks, done: taskProgress?.done ?? 0, total: taskProgress?.total ?? 0 }))),
    orNull(() => listPinnedDocs(db, userId, workspace)),
  ]);
  return { followUps, messages, upcomingEvents, projects, pinned };
}
