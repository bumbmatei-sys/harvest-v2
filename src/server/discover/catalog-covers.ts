import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";

/**
 * Cover images for course and product cards (Discover, creator pages). The address is the catalogue's own cover route; it is only given to an item that
 * really has one, which the database's catalogue asset rule decides (published, public or by link, a ready cover image), so a card without a cover falls back
 * to the initials band and never requests a missing file. A failed read leaves the card without a cover. No server-only import: the Discover search module
 * (also used by unit tests) depends on this file.
 */
const slugShape = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const capacity = 48;

export const catalogCoverSrc = (slug: string) => `/api/catalog/${encodeURIComponent(slug)}/cover`;

async function hasCover(db: Database, slug: string) {
  try {
    const { rows } = await db.execute<{ data: unknown }>(sql`select public.catalog_assets(${slug}, 'cover', null::uuid, null::uuid) as data`);
    return rows[0]?.data != null;
  } catch { return false; }
}

/** Adds `coverUrl` to course and product cards that have a cover; every other card keeps what it already has. */
export async function withCatalogCovers<T extends { type?: "community" | "course" | "product"; slug: string; coverUrl?: string | null }>(db: Database, items: T[]): Promise<T[]> {
  const wanted = items.filter((item) => (item.type === "course" || item.type === "product") && slugShape.test(item.slug)).slice(0, capacity);
  if (wanted.length === 0) return items;
  const found = new Set((await Promise.all(wanted.map(async (item) => (await hasCover(db, item.slug)) ? item.slug : null))).filter((slug): slug is string => slug !== null));
  return items.map((item) => (found.has(item.slug) && (item.type === "course" || item.type === "product") ? { ...item, coverUrl: catalogCoverSrc(item.slug) } : item));
}
