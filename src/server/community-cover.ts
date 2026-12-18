import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communitySlugPattern } from "../lib/community-editor";
import { withUser } from "./tenancy";

/** The member hero's cover (0250): the database definer applies the read rule (the caller can read the published community, the file is ready and unretired). */
type Cover = { id: string; key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" };
export async function memberCommunityCover(db: Database, userId: string, slug: string): Promise<Cover | null> {
  if (!z.string().regex(communitySlugPattern).safeParse(slug).success) return null;
  return withUser(db, userId, async (tx) => (await tx.execute<{ v: Cover | null }>(sql`select public.community_member_cover(${slug}) as v`)).rows[0]?.v ?? null);
}
