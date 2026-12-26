import "server-only";
import type { Database } from "../db/client";
import { latestNotices, personalNoticeCommunities } from "../lib/personal-home";
import type { PersonalNotice } from "../components/home/personal-notifications";
import { joinedCommunities } from "./community-joining";
import { listNotifications } from "./community-notifications";

/**
 * The person's notices across their joined communities (each community's own bell list, at most `personalNoticeCommunities` communities), newest
 * first, the first `limit` rows, with the sum of those communities' unread counts (the Home bell, FA-8). Shared by the personal Home and the free
 * app's Notifications screen (FA-4). A community that refuses (left a moment ago, switched off) adds nothing rather than failing the page.
 */
export async function personalNoticeSummary(db: Database, userId: string, limit: number,
  /** The joined communities when the caller has read them already. */ known?: readonly { slug: string; name: string }[]): Promise<{ unread: number; items: PersonalNotice[]; /** Unread notices per community slug (the Home's "N new" badges). */ unreadBySlug: Record<string, number> }> {
  const joined = known ?? await joinedCommunities(db, userId);
  const lists = await Promise.all(joined.slice(0, personalNoticeCommunities).map(async (community) => {
    try {
      const list = await listNotifications(db, userId, community.slug);
      return { slug: community.slug, unread: list.unread, items: list.items.map((item): PersonalNotice => ({ ...item, slug: community.slug, community: community.name })) };
    } catch { return { slug: community.slug, unread: 0, items: [] }; }
  }));
  return { unread: lists.reduce((sum, list) => sum + list.unread, 0), items: latestNotices(lists.map((list) => list.items), limit), unreadBySlug: Object.fromEntries(lists.map((list) => [list.slug, list.unread])) };
}

/** The notices alone (FA-4's Notifications screen). */
export async function listPersonalNotices(db: Database, userId: string, limit: number, known?: readonly { slug: string; name: string }[]): Promise<PersonalNotice[]> {
  return (await personalNoticeSummary(db, userId, limit, known)).items;
}
