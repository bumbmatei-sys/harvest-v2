import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { withUser } from "./tenancy";

export type BlockedPerson = { userId: string; name: string; community: string; slug: string };

/**
 * Settings > Privacy > Blocked people: the people this person blocked in community direct messages, by the name they use there. Row level
 * security shows a block to its blocker only; communities the person has left are not listed (the block has no effect there).
 */
export function listBlockedPeople(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => (await tx.execute<BlockedPerson>(sql`
    select b.blocked_id as "userId", u.name, c.name as community, c.slug
    from community_dm_blocks b
    join communities c on c.tenant_id = b.tenant_id and c.id = b.community_id and c.status = 'published' and c.chat_enabled
    join community_memberships m on m.tenant_id = b.tenant_id and m.community_id = b.community_id and m.user_id = b.blocker_id and m.status = 'active'
    join users u on u.id = b.blocked_id
    where b.blocker_id = ${userId}
    order by u.name, c.name, b.blocked_id limit 200`)).rows);
}
