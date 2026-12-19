import { and, eq, sql } from "drizzle-orm";
import { communities, communityMemberships } from "../db/schema";
import { chatUnreadTotal } from "../lib/chat-view";
import { chatState, communityChatEnabled } from "./community-chat";
import { withUser } from "./tenancy";
import type { Database } from "../db/client";
import { listPinnedDocs, type FavoriteLink } from "./docs";
import { AccessError } from "./permissions";
import { inboxSidebar } from "./social/inbox-read";
import { listTaskProjects } from "./task-projects";
import { withTenant } from "./tenancy";

/**
 * The ministry Home body's own reads (UI rework R2). Each one checks the member's permission for its module and answers `null` when the member may
 * not read it (or the module is off), so the Home shows only what they can open. Nothing here writes.
 */
export type HomeProject = { id: string; name: string; color: string | null; open: number; done: number };
export type MinistryHomeBody = { followUps: number | null; messages: number | null; projects: HomeProject[] | null; pinned: FavoriteLink[] | null };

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

/** Unread chat (channels that are not muted) and direct-message conversations in the ministry's communities the member belongs to. Reads only what they may read. */
export async function communityUnreadCount(db: Database, userId: string, workspace: string) {
  if (!communityChatEnabled()) return null;
  const joined = await withUser(db, userId, (tx) => tx.select({ slug: communities.slug }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.tenantId, workspace), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .limit(20));
  let total = 0;
  for (const { slug } of joined) {
    const state = await chatState(db, userId, slug).catch(() => null);
    if (!state || "notModified" in state) continue;
    total += chatUnreadTotal(state.channels ?? []) + (state.dm?.unreadConversations ?? 0);
  }
  return total;
}

/** Messages unread: community chat and DMs plus the social inbox, each only where the member may read it; null when they may read neither. */
export async function unreadMessageCount(db: Database, userId: string, workspace: string) {
  const [social, community] = await Promise.all([socialUnreadCount(db, userId, workspace).catch(() => null), communityUnreadCount(db, userId, workspace).catch(() => null)]);
  return social === null && community === null ? null : (social ?? 0) + (community ?? 0);
}

export async function ministryHomeBody(db: Database, userId: string, workspace: string): Promise<MinistryHomeBody> {
  const [followUps, messages, projects, pinned] = await Promise.all([
    orNull(() => myFollowUpCount(db, userId, workspace)),
    orNull(() => unreadMessageCount(db, userId, workspace)),
    orNull(async () => (await listTaskProjects(db, userId, workspace)).projects.map(({ id, name, color, open, done }) => ({ id, name, color, open, done }))),
    orNull(() => listPinnedDocs(db, userId, workspace)),
  ]);
  return { followUps, messages, projects, pinned };
}
