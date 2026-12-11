import type { Database } from "../db/client";
import { getCommunity } from "./communities";
import { forumContext } from "./community-forum";
import { AccessError } from "./permissions";

/**
 * The ministry-side Points pages are for the community's own hosts. Returns the community (its slug and name) when the viewer may read it in the ministry
 * and is an owner, admin or moderator of it; null otherwise (a plain member, a ministry reader who is not a member, or no access), so the page shows the
 * access notice instead of controls the database would refuse.
 */
export async function pointsHostCommunity(db: Database, actor: string, tenant: string, communityId: string) {
  const community = await getCommunity(db, actor, tenant, communityId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!community) return null;
  const ctx = await forumContext(db, actor, community.slug);
  return ctx && ["owner", "admin", "moderator"].includes(ctx.role) ? community : null;
}
