import { and, eq } from "drizzle-orm";
import { communities, communityMemberships } from "../db/schema";
import type { Database } from "../db/client";
import { communityChatEnabled } from "./community-chat";
import { withUser } from "./tenancy";

/** The most communities the New message sheet offers (one read, no paging: a member of more is offered their first ones by name). */
export const messageCommunityLimit = 20;
export type MessageCommunity = { slug: string; name: string };

/**
 * The communities (one ministry's, or with `workspace` null every one the person is in) where this member can start a private message: published, chat on, direct messages open to members, and the member is active in it.
 * Empty when community chat is off. Read as the member (row-level security), so it never shows a community they cannot open. The server still decides each send.
 */
export async function messageCommunities(db: Database, userId: string, workspace: string | null): Promise<MessageCommunity[]> {
  if (!communityChatEnabled()) return [];
  return withUser(db, userId, (tx) => tx.select({ slug: communities.slug, name: communities.name }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), workspace ? eq(communityMemberships.tenantId, workspace) : undefined, eq(communityMemberships.status, "active"),
      eq(communities.status, "published"), eq(communities.chatEnabled, true), eq(communities.dmPolicy, "members")))
    .orderBy(communities.name).limit(messageCommunityLimit));
}
