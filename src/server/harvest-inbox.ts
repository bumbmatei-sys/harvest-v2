import { and, eq, type SQL } from "drizzle-orm";
import { communities, communityMemberships } from "../db/schema";
import type { Database } from "../db/client";
import { chatUnreadTotal } from "../lib/chat-view";
import type { DmList } from "../lib/dm-view";
import type { HarvestRow } from "../lib/harvest-inbox";
import { chatState, communityChatEnabled } from "./community-chat";
import { dmList } from "./community-dm";
import { communityUnreadLimit } from "./home-body";
import { withUser } from "./tenancy";

/**
 * The Inbox's Harvest channel (UI rework R4): the member's private messages and the chat channels with unread messages, in the communities of this ministry
 * they belong to. Read-only: each community is read through its own permissioned chat and message reads (the same ones the community screens use), so a member
 * sees nothing there they could not open. At most `communityUnreadLimit` communities are read; a community whose read fails is left out. Null when chat is off.
 */
/** The published communities the person is an active member of, by name, read as that person (`withUser`). A ministry's Inbox passes its workspace; the personal Connect list (workspace null) reads every community the person belongs to. */
function joinedCommunities(db: Database, userId: string, workspace: string | null) {
  const scope: (SQL | undefined)[] = workspace === null ? [] : [eq(communityMemberships.tenantId, workspace)];
  return withUser(db, userId, (tx) => tx.select({ slug: communities.slug, name: communities.name }).from(communityMemberships)
    .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
    .where(and(eq(communityMemberships.userId, userId), ...scope, eq(communityMemberships.status, "active"), eq(communities.status, "published")))
    .orderBy(communities.name).limit(communityUnreadLimit));
}

export async function harvestConversations(db: Database, userId: string, workspace: string | null, options: { channels?: "unread" | "all" } = {}): Promise<HarvestRow[] | null> {
  if (!communityChatEnabled()) return null;
  const joined = await joinedCommunities(db, userId, workspace);
  const rows: HarvestRow[] = [];
  for (const { slug, name } of joined) {
    const [state, dms] = await Promise.all([chatState(db, userId, slug).catch(() => null), dmList(db, userId, slug).catch(() => null)]);
    if (state && !("notModified" in state)) {
      for (const channel of state.channels ?? []) {
        if ((options.channels === "all" || channel.unread > 0) && !channel.archived) rows.push({ key: `channel:${channel.id}`, kind: "channel", slug, communityName: name, id: channel.id, latestRev: channel.latestRev, title: `#${channel.name}`, preview: null, at: null, unread: channel.unread });
      }
    }
    const list = dms as (Partial<DmList> & { outcome?: string }) | null;
    for (const item of list?.items ?? []) {
      rows.push({ key: `dm:${item.id}`, kind: "dm", slug, communityName: name, id: item.id, latestRev: item.latestRev, title: item.otherName ?? "", preview: item.preview ?? null, at: item.lastMessageAt, unread: item.unread });
    }
  }
  return rows.sort((a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0) || a.key.localeCompare(b.key));
}

/**
 * Count only: the Harvest channel's unread total for an Inbox badge, without reading message previews or the conversation list. Per community, the unread
 * chat channels that are not archived (muted channels count as the chat screens count them: mentions only, or nothing) plus the private conversations with
 * unread messages, from the same permissioned chat read the community screens use. Same scope as `harvestConversations` (a ministry's communities, or every
 * community when `workspace` is null); a community whose read fails counts as zero. Null when chat is off.
 */
export async function harvestUnreadCount(db: Database, userId: string, workspace: string | null): Promise<number | null> {
  if (!communityChatEnabled()) return null;
  let total = 0;
  for (const { slug } of await joinedCommunities(db, userId, workspace)) {
    const state = await chatState(db, userId, slug).catch(() => null);
    if (!state || "notModified" in state) continue;
    total += chatUnreadTotal((state.channels ?? []).filter((channel) => !channel.archived)) + (state.dm?.unreadConversations ?? 0);
  }
  return total;
}
