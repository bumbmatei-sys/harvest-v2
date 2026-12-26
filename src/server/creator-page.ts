import { sql } from "drizzle-orm";
import { withoutAmounts } from "../lib/discover-ui";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { publicCatalogDirectory } from "./catalog-assets";
import { withCommunityPictures } from "./community-pictures-public";
import { withCatalogCovers } from "./discover/catalog-covers";
import type { DiscoverCard } from "./discover/public";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { publicMinistryProfile } from "./ministry-profile";
import { AccessError } from "./permissions";

/**
 * Public creator and author pages (server only; the screens come later). Every list here is the same set Discover shows for the ministry:
 * approved for exactly its current public fields, ministry not suspended, and for courses and products the owner's opt-in and a still
 * published, listed or public item (the `creator_visible_listings` rule in 0172). Cards carry the sanitized Discover fields and never a
 * tenant id, member, enrolment or price beyond the listing's own label. Nothing is written; a ministry with nothing public answers 404.
 */
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const tenantId = z.uuid();
const creatorTypes = ["community", "course", "product"] as const;
type Counts = Record<typeof creatorTypes[number], number>;
type Listings = { hostName: string; counts: Counts; items: DiscoverCard[]; more: boolean };

const cursorShape = z.tuple([z.iso.datetime({ offset: true }), z.uuid()]);
/** An opaque keyset cursor: the last card's change time and id. */
export function encodeCreatorCursor(card: Pick<DiscoverCard, "updatedAt" | "id">) {
  return Buffer.from(JSON.stringify([card.updatedAt, card.id])).toString("base64url");
}
export function decodeCreatorCursor(cursor: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); } catch { throw invalidQuery(); }
  const result = cursorShape.safeParse(parsed);
  if (!result.success) throw invalidQuery();
  return { at: result.data[0], id: result.data[1] };
}
const invalidQuery = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));

const pageQuery = z.object({
  type: z.enum(creatorTypes).optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(48).default(24),
}).strict();

async function profileOrNull(db: Database, tenant: string) {
  try { return await publicMinistryProfile(db, tenant); } catch (error) {
    if (error instanceof AccessError && error.status === 404) return null;
    throw error;
  }
}

function profileName(profile: Awaited<ReturnType<typeof profileOrNull>>) {
  const name = profile?.fields.name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

/**
 * GET /api/public/ministries/{tenantId}/page: the ministry's or creator's public page. The published ministry profile (or null) and one page
 * of its public listings, newest change first, optionally one type only, with counts per type for tabs.
 */
export async function publicCreatorPage(db: Database, rawTenant: string, query: unknown) {
  if (!freeCatalogEnabled()) throw missing();
  const parsedTenant = tenantId.safeParse(rawTenant);
  if (!parsedTenant.success) throw missing();
  const parsed = pageQuery.safeParse(query);
  if (!parsed.success) throw invalidQuery();
  const { type, cursor, limit } = parsed.data;
  const after = cursor ? decodeCreatorCursor(cursor) : null;
  const { rows: [{ data }] } = await db.execute<{ data: Listings | null }>(sql`
    select public.creator_listings(${parsedTenant.data}::uuid, ${type ?? null}, ${after?.at ?? null}::timestamptz, ${after?.id ?? null}::uuid, ${limit}) as data`);
  const profile = await profileOrNull(db, parsedTenant.data);
  if (!data && !profile) throw missing();
  const items = data ? withoutAmounts(await withCatalogCovers(db, await withCommunityPictures(db, data.items))) : [];
  return {
    name: profileName(profile) ?? data?.hostName ?? null,
    profile,
    counts: data?.counts ?? { community: 0, course: 0, product: 0 },
    items,
    next: data?.more && items.length ? encodeCreatorCursor(items[items.length - 1]) : null,
  };
}

const authorQuery = z.object({
  after: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(48).default(24),
}).strict();
const authorId = z.string().min(1).max(128);

/**
 * GET /api/public/ministries/{tenantId}/authors/{authorId}: one author's public courses and products in a ministry, the catalogue directory's
 * own rule (published, listed or public, opted in, approved, not suspended). An author with nothing public answers 404, so the route cannot
 * be used to learn whether an account exists or belongs to the ministry. The author's name is the account display name the directory
 * already shows on each card; nothing else about the person is read.
 */
export async function publicAuthorPage(db: Database, rawTenant: string, rawAuthor: string, query: unknown) {
  if (!freeCatalogEnabled()) throw missing();
  const tenant = tenantId.safeParse(rawTenant), author = authorId.safeParse(rawAuthor);
  if (!tenant.success || !author.success) throw missing();
  const parsed = authorQuery.safeParse(query);
  if (!parsed.success) throw invalidQuery();
  const { after, limit } = parsed.data;
  const page = await publicCatalogDirectory(db, tenant.data, { author: author.data, limit, ...(after ? { after } : {}) });
  const named = page.items.find(item => item.author)?.author
    ?? (await publicCatalogDirectory(db, tenant.data, { author: author.data, limit: 1 })).items[0]?.author;
  if (!named) throw missing();
  return { author: named, items: page.items, next: page.next };
}

const moreLimit = z.coerce.number().int().min(1).max(12).default(6);
const slugShape = z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/);

/**
 * GET /api/catalog/{slug}/more: "More from this creator" under a course or product page. Only an item anyone may open by its link
 * (published; listed, unlisted or public) answers, with the same public listings of its ministry minus the item itself. A members-only,
 * hidden, draft or unknown item answers 404, so the route never reveals which ministry owns a private item.
 */
export async function moreFromCreator(db: Database, rawSlug: string, query: unknown) {
  if (!freeCatalogEnabled()) throw missing();
  const slug = slugShape.safeParse(rawSlug);
  if (!slug.success) throw missing();
  const parsed = z.object({ limit: moreLimit }).strict().safeParse(query);
  if (!parsed.success) throw invalidQuery();
  const { rows: [{ data }] } = await db.execute<{ data: { items: DiscoverCard[] } | null }>(sql`
    select public.catalog_more_from_creator(${slug.data}, ${parsed.data.limit}) as data`);
  if (!data) throw missing();
  return { ...data, items: withoutAmounts(await withCatalogCovers(db, await withCommunityPictures(db, data.items))) };
}

/** The address of the item's ministry's public page, or null where that page shows nothing (the ministry is then named, not linked). */
export async function ministryPageHref(db: Database, rawSlug: string): Promise<string | null> {
  const slug = slugShape.safeParse(rawSlug);
  if (!freeCatalogEnabled() || !slug.success) return null;
  const { rows: [row] } = await db.execute<{ id: string | null }>(sql`select public.catalog_ministry(${slug.data}) as id`);
  if (!row?.id) return null;
  try { await publicCreatorPage(db, row.id, { limit: "1" }); } catch (error) {
    if (error instanceof AccessError && error.status === 404) return null;
    throw error;
  }
  return `/creators/${row.id}`;
}

/** The id Discover lists a course or product under, or null while it does not list it: what Save on the item's own page needs. */
export async function discoverListingId(db: Database, rawSlug: string): Promise<string | null> {
  const slug = slugShape.safeParse(rawSlug);
  if (!freeCatalogEnabled() || !slug.success) return null;
  const { rows: [row] } = await db.execute<{ id: string | null }>(sql`select public.catalog_discover_id(${slug.data}) as id`);
  return row?.id ?? null;
}
