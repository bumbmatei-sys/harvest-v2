import type { Database } from "../db/client";
import type { FreeCreateOptions } from "../lib/navigation";
import { communitiesEnabled } from "./communities-mode";
import { myCommunities } from "./community-joining";
import { forumContextTx } from "./community-forum";
import { messageCommunities } from "./message-communities";
import { withUser } from "./tenancy";

/** At most this many communities are offered in the + sheet; the rest stay reachable from Home > Communities. */
const limit = 24;

/**
 * FA-3: what a free personal account can create from the phone + sheet, read from existing data only (no new table or route): the communities
 * where a private message can start, and a post in each joined community whose forum lets this person post (the forum's own rule, `canCreatePost`: not muted, and either a host or a
 * community where members may post in at least one category). The category is the first one the person may post in, so the forum opens its
 * existing composer there (`?new=`). Any failure drops the community rows; Prayer and Reminder, which need no read, still show.
 */
export async function freeCreateOptions(db: Database, userId: string): Promise<FreeCreateOptions> {
  if (!communitiesEnabled()) return { communities: [] };
  const message = await messageCommunities(db, userId, null).catch(() => []);
  try {
    const joined = (await myCommunities(db, userId)).joined.slice(0, limit);
    if (!joined.length) return { communities: [], message };
    const contexts = await withUser(db, userId, async (tx) => {
      const found = [];
      for (const community of joined) found.push(await forumContextTx(tx, userId, community.slug));
      return found;
    });
    return { message, communities: contexts.flatMap((context) => {
      if (!context?.canCreatePost) return [];
      const category = context.categories.find((item) => context.canModerate || !item.hostsOnly);
      return category ? [{ slug: context.slug, name: context.name, categoryId: category.id }] : [];
    }) };
  } catch {
    return { communities: [], message };
  }
}
