import type { Database } from "../db/client";
import type { FreeCreateOptions } from "../lib/navigation";
import { communitiesEnabled } from "./communities-mode";
import { myCommunities } from "./community-joining";
import { forumContextTx } from "./community-forum";
import { withUser } from "./tenancy";

/** At most this many communities are offered in the + sheet; the rest stay reachable from Home > Communities. */
const limit = 24;

/**
 * FA-3: what a free personal account can create from the phone + sheet, read from existing data only (no new table or route). Today that is a
 * post in each joined community whose forum lets this person post (the forum's own rule, `canCreatePost`: not muted, and either a host or a
 * community where members may post in at least one category). The category is the first one the person may post in, so the forum opens its
 * existing composer there (`?new=`). Any failure leaves the sheet empty, so the + simply does not show.
 */
export async function freeCreateOptions(db: Database, userId: string): Promise<FreeCreateOptions> {
  if (!communitiesEnabled()) return { communities: [] };
  try {
    const joined = (await myCommunities(db, userId)).joined.slice(0, limit);
    if (!joined.length) return { communities: [] };
    const contexts = await withUser(db, userId, async (tx) => {
      const found = [];
      for (const community of joined) found.push(await forumContextTx(tx, userId, community.slug));
      return found;
    });
    return { communities: contexts.flatMap((context) => {
      if (!context?.canCreatePost) return [];
      const category = context.categories.find((item) => context.canModerate || !item.hostsOnly);
      return category ? [{ slug: context.slug, name: context.name, categoryId: category.id }] : [];
    }) };
  } catch {
    return { communities: [] };
  }
}
