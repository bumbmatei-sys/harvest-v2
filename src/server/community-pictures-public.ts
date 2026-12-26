import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { communitySlugPattern } from "../lib/community-editor";
import { uuidInput } from "../lib/contact-input";
/**
 * Public community pictures (founder, 4 Dec; 0189): the public community page and Discover cards. Every rule is applied in the database definers
 * (community_public_picture, discover_community_pictures); this module only shapes the answers. No server-only imports, so the Discover search
 * module (also used by unit tests) can depend on it.
 */
type PublicPicture = { id: string; key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" };
const publicSlug = z.string().regex(communitySlugPattern);

/**
 * The picture of a community's public page, or null. The database applies the page's own rule (published, not hidden, not paused by Harvest; an
 * invitation never widens it) and requires a ready, unretired file of that community and ministry. The storage key stays on the server.
 */
export async function publicCommunityPicture(db: Database, slug: string): Promise<PublicPicture | null> {
  if (!publicSlug.safeParse(slug).success) return null;
  const { rows: [row] } = await db.transaction((tx) => tx.execute<{ v: PublicPicture | null }>(sql`select public.community_public_picture(${slug}) as v`));
  return row?.v ?? null;
}

/** The cover of a community's public page, under the same rule as its picture; null for none. */
export async function publicCommunityCover(db: Database, slug: string): Promise<PublicPicture | null> {
  if (!publicSlug.safeParse(slug).success) return null;
  const { rows: [row] } = await db.transaction((tx) => tx.execute<{ v: PublicPicture | null }>(sql`select public.community_public_cover(${slug}) as v`));
  return row?.v ?? null;
}

/** The public page's image address for a community picture (`?v=` the file id, so a new picture is a new address), or null for the initials. */
export const publicCommunityPictureSrc = (slug: string, fileId: string | null | undefined) =>
  fileId ? `/communities/${encodeURIComponent(slug)}/picture?v=${fileId}` : null;

/**
 * Picture file ids for Discover cards, keyed by community id: only communities Discover shows (published, listed, owner opt-in, platform approval
 * of the current public fields, ministry not suspended, not paused) that have a ready, unretired picture. Everything else gets no entry.
 */
export async function discoverCommunityPictures(db: Database, ids: readonly string[]): Promise<Map<string, string>> {
  const valid = [...new Set(ids.filter((id) => uuidInput.safeParse(id).success))].slice(0, 100);
  if (valid.length === 0) return new Map();
  const { rows: [row] } = await db.transaction((tx) => tx.execute<{ v: Record<string, string> }>(sql`select public.discover_community_pictures(${`{${valid.join(",")}}`}::uuid[]) as v`));
  return new Map(Object.entries(row?.v ?? {}));
}

/** Adds each community's picture address to Discover items, read through the database's Discover rule. A failed read shows the initials. */
export async function withCommunityPictures<T extends { type?: "community" | "course" | "product"; id: string; slug: string }>(db: Database, items: T[]): Promise<(T & { coverUrl: string | null })[]> {
  const community = (item: T) => (item.type ?? "community") === "community";
  const ids = items.filter(community).map((item) => item.id);
  const pictures = ids.length ? await discoverCommunityPictures(db, ids).catch(() => new Map<string, string>()) : new Map<string, string>();
  return items.map((item) => ({ ...item, coverUrl: community(item) ? publicCommunityPictureSrc(item.slug, pictures.get(item.id)) : null }));
}
