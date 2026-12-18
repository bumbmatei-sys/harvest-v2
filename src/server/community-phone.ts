import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { communities } from "../db/schema";
import { memberDirectory, type DirectoryMember } from "./community-forum";
import { communityShelf, type ShelfItem } from "./community-shelf";
import { withUser } from "./tenancy";

/** Phones (founder mockup, docs/design/communities-phone): what the community header, its sheets and the Overview read, in one member-scoped bundle. Every read goes through the existing RLS-checked functions. */
export type CommunityPhone = { me: string; members: DirectoryMember[]; memberCount: number; rules: string[]; products: ShelfItem[]; /** The community has a picture, so the header asks for it (none: the leaf, with no request). */ hasPicture: boolean; /** The hero cover's file id (0250), the cache key of its member address; null shows the plain band. */ cover: string | null };

/** The members shown in the sheet: hosts first, then the others alphabetically, capped so a very large community does not slow every screen. */
const sheetMembers = 200;
const roleRank = (role: string) => role === "owner" ? 0 : role === "admin" ? 1 : role === "moderator" ? 2 : 3;

export async function communityPhone(db: Database, userId: string, slug: string): Promise<CommunityPhone | null> {
  const directory = await memberDirectory(db, userId, slug).catch(() => null);
  if (!directory) return null;
  const [courses, downloads] = await Promise.all([communityShelf(db, userId, slug, "course"), communityShelf(db, userId, slug, "download")]);
  const products = [...(courses?.items ?? []), ...(downloads?.items ?? [])].sort((a, b) => Number(b.featured) - Number(a.featured));
  const members = [...directory.members].sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name)).slice(0, sheetMembers);
  const [row] = await withUser(db, userId, (tx) => tx.select({ picture: communities.pictureFileId, cover: communities.coverFileId }).from(communities).where(and(eq(communities.tenantId, directory.context.tenantId), eq(communities.id, directory.context.id))));
  return { me: userId, members, memberCount: directory.members.length, rules: directory.context.rulesList, products, hasPicture: Boolean(row?.picture), cover: row?.cover ?? null };
}

/** The newest visible message of each channel, for the "Join the conversation" rows (read under RLS with the same channel test the chat uses). */
export async function channelPreviews(db: Database, userId: string, slug: string, channelIds: string[]): Promise<Record<string, string>> {
  if (!channelIds.length) return {};
  return withUser(db, userId, async (tx) => {
    const result = await tx.execute<{ id: string; body: string | null }>(sql`
      select c.id, (select m.body from public.community_messages m where m.channel_id=c.id and m.deleted_at is null and m.held_at is null and m.parent_id is null order by m.seq desc limit 1) as body
      from public.community_channels c
      join public.communities k on k.tenant_id=c.tenant_id and k.id=c.community_id
      where k.slug=${slug} and c.id=any(${sql.param(channelIds)}::uuid[]) and c.archived_at is null and public.community_channel_can_read(c.tenant_id,c.community_id,c.id)`);
    return Object.fromEntries(result.rows.filter((row) => row.body).map((row) => [row.id, row.body!.slice(0, 140)]));
  });
}
