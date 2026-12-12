import "server-only";
import type { Database } from "../db/client";
import { latestNotices, personalNoticeCommunities } from "../lib/personal-home";
import type { PersonalNotice } from "../components/home/personal-notifications";
import { joinedCommunities } from "./community-joining";
import { listNotifications } from "./community-notifications";

/**
 * The person's notices across their joined communities (each community's own bell list, at most `personalNoticeCommunities` communities), newest
 * first, the first `limit` rows. Shared by the personal Home and the free app's Notifications screen (FA-4). A community that refuses (left a moment
 * ago, switched off) adds nothing rather than failing the page.
 */
export async function listPersonalNotices(db: Database, userId: string, limit: number,
  /** The joined communities when the caller has read them already. */ known?: readonly { slug: string; name: string }[]): Promise<PersonalNotice[]> {
  const joined = known ?? await joinedCommunities(db, userId);
  const lists = await Promise.all(joined.slice(0, personalNoticeCommunities).map(async (community) => {
    try { return (await listNotifications(db, userId, community.slug)).items.map((item): PersonalNotice => ({ ...item, slug: community.slug, community: community.name })); } catch { return []; }
  }));
  return latestNotices(lists, limit);
}
