import type { Database } from "../db/client";
import type { FreeCreateOptions } from "../lib/navigation";
import { communitiesEnabled } from "./communities-mode";
import { postingCommunities } from "./community-forum";
import { messageCommunities } from "./message-communities";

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
  // Two independent reads, together. A failure of either leaves only its own rows out.
  const [message, communities] = await Promise.all([
    messageCommunities(db, userId, null).catch(() => []),
    postingCommunities(db, userId, limit).catch(() => []),
  ]);
  return { message, communities };
}
