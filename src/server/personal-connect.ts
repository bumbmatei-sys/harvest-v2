import "server-only";
import { and, eq } from "drizzle-orm";
import { communities, communityMemberships } from "../db/schema";
import type { Database } from "../db/client";
import type { HarvestRow } from "../lib/harvest-inbox";
import { communityChatEnabled } from "./community-chat";
import { harvestConversations } from "./harvest-inbox";
import { withUser } from "./tenancy";

export type ChatCommunity = { slug: string; name: string };
/** The person's communities where they can start a private message (published, chat on, direct messages open to members). Empty when community chat is off. */
export async function messageableCommunities(db: Database, userId: string): Promise<ChatCommunity[]> {
  if (!communityChatEnabled()) return [];
  return withUser(db, userId, (tx) => tx.select({ slug: communities.slug, name: communities.name }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), eq(communityMemberships.status, "active"), eq(communities.status, "published"), eq(communities.chatEnabled, true), eq(communities.dmPolicy, "members")))
    .orderBy(communities.name).limit(20));
}
/**
 * The personal Connect screen's reads (R5-4): every community conversation the person can read (private messages and chat channels, from the communities' own chat and message
 * reads, `harvestConversations`) and the communities where they can start a private message (published, chat on, direct messages open to members). Null when community chat is off.
 */
export async function personalChats(db: Database, userId: string): Promise<{ rows: HarvestRow[]; canMessage: ChatCommunity[] } | null> {
  if (!communityChatEnabled()) return null;
  const [rows, canMessage] = await Promise.all([harvestConversations(db, userId, null, { channels: "all" }), messageableCommunities(db, userId)]);
  return { rows: rows ?? [], canMessage };
}
