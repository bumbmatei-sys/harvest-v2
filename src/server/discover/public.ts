import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { communityMemberships, entitlements } from "../../db/schema";
import type { Database } from "../../db/client";
import { decodeCursor, discoverPageSize, encodeCursor, legacyDiscoverSorts, reportInput, searchInput, type SearchInput } from "../../lib/discover";
import { withUser } from "../tenancy";
import { withCommunityPictures } from "../community-pictures-public";
import { withCatalogCovers } from "./catalog-covers";
import { AccessError } from "../permissions";
import { message } from "../../i18n/messages";
import { DiscoverValidationError, invalid } from "./owner";
import { assertDiscoverEnabled, type DiscoverDeps } from "./registry";

export type DiscoverCard = { type: "community" | "course" | "product"; id: string; slug: string; name: string; summary: string | null; hostName: string; category: string | null; language: string | null;
  audience: string | null; free: boolean; pricing: string; admission: string[] | null; updatedAt: string;
  /** Search results only (0190): the list price in minor units (0 when free, null when unknown) and its currency (null when free or unknown). */
  priceCents?: number | null; currency?: string | null;
  /** Communities in search results (0190): active members once there are 5 or more, otherwise null (the small-group rule); never who they are. */
  memberCount?: number | null;
  /** A community's public picture (its page's picture route) or a course's or product's cover (the catalogue cover route), only when Discover may show it; absent without one. */
  coverUrl?: string | null };

/** Query-string form: `free` is "1" or "0", `saved` is "1"; a retired sort (`name`) opens as relevance; anything else unknown is refused rather than ignored. */
export function parseSearch(params: URLSearchParams) {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of params) { if (k in raw) throw invalid("DISCOVER_INVALID_QUERY"); raw[k] = v; }
  if (typeof raw.sort === "string" && Object.hasOwn(legacyDiscoverSorts, raw.sort)) raw.sort = legacyDiscoverSorts[raw.sort];
  if ("free" in raw) { if (raw.free !== "1" && raw.free !== "0") throw invalid("DISCOVER_INVALID_QUERY"); raw.free = raw.free === "1"; }
  // "Saved only" (0190) is "1" or absent; it needs a signed-in caller (searchDiscover checks).
  if ("saved" in raw && raw.saved !== "1") throw invalid("DISCOVER_INVALID_QUERY");
  const saved = raw.saved === "1";
  delete raw.saved;
  const parsed = searchInput.safeParse(raw);
  if (!parsed.success) throw invalid("DISCOVER_INVALID_QUERY");
  return { ...parsed.data, ...(saved ? { saved } : {}) };
}

/**
 * Public, unauthenticated search. Every rule is applied in the database function (server side, not in the UI): the item is published, listed and opted in (it has a projection row),
 * approved for exactly its current public fields, and its ministry is not suspended. The response carries sanitized listing fields and per-type facet counts, never a tenant id or member data.
 */
export async function searchDiscover(db: Database, rawQuery: URLSearchParams | unknown, deps: DiscoverDeps, user: string | null = null) {
  assertDiscoverEnabled(deps);
  const q: SearchInput & { saved?: boolean } = rawQuery instanceof URLSearchParams ? parseSearch(rawQuery) : searchInput.parse(rawQuery);
  let offset: number;
  try { offset = decodeCursor(q.cursor); } catch { throw invalid("DISCOVER_INVALID_CURSOR"); }
  // "Saved only" reads the caller's own saves inside the database function, under the same visibility rule as every search.
  if (q.saved && !user) throw new AccessError(401, message("Errors.signInToContinue"));
  const run = (tx: Parameters<Parameters<Database["transaction"]>[0]>[0]) => tx.execute<{ v: { items: DiscoverCard[]; hasMore: boolean; facets: Record<string, number> } }>(sql`select public.discover_search(${q.q ?? ""}, ${q.type ?? null}, ${q.category ?? null}, ${q.language ?? null},
    ${q.audience ?? null}, ${q.free ?? null}, ${q.sort}, ${offset}, ${discoverPageSize}, ${q.saved === true}) as v`);
  const { rows } = q.saved && user ? await withUser(db, user, run) : await db.transaction(run);
  const result = rows[0].v;
  return { items: await withCatalogCovers(db, await withCommunityPictures(db, result.items)), facets: { community: 0, course: 0, product: 0, ...result.facets }, next: result.hasMore ? encodeCursor(offset + discoverPageSize) : null };
}

/** A signed-in person flags a visible listing for the platform. The ministry never learns who reported. */
export async function reportListing(db: Database, user: string, raw: unknown, deps: DiscoverDeps) {
  assertDiscoverEnabled(deps);
  const input = reportInput.safeParse(raw);
  if (!input.success) throw invalid("DISCOVER_INVALID_REPORT");
  const status = await withUser(db, user, async (tx) => (await tx.execute<{ s: string }>(sql`select public.discover_report(${input.data.type}, ${input.data.id}::uuid, ${input.data.reason}, ${input.data.note ?? null}) as s`)).rows[0].s);
  if (status === "unknown") throw new AccessError(404, message("Errors.workspaceUnavailable"));
  if (status === "rate_limited") throw new AccessError(429, message("Errors.somethingWentWrongPleaseTryAgain"));
  return { status: status as "reported" | "duplicate" };
}
export const recommendedCount = 3;
/**
 * C20 "Recommended": approved public listings only (the database function applies the same visibility rule as search). For a signed-in person the only personal input is what
 * they themselves joined or enrolled in, read under their own row policy and used for its public category; signed out (or with nothing joined) the order is non-personal:
 * the most recent public change first. Recommending never joins, enrols or charges anyone.
 */
export async function recommendDiscover(db: Database, user: string | null, type: DiscoverCard["type"] | undefined, deps: DiscoverDeps, limit = recommendedCount) {
  assertDiscoverEnabled(deps);
  const run = async (tx: Parameters<Parameters<Database["transaction"]>[0]>[0], seed: string[]) =>
    (await tx.execute<{ v: DiscoverCard[] }>(sql`select public.discover_recommend(${type ?? null}, ${`{${seed.join(",")}}`}::uuid[], ${limit}) as v`)).rows[0].v;
  if (!user) return { items: await withCatalogCovers(db, await withCommunityPictures(db, await db.transaction(tx => run(tx, [])))), personal: false };
  const picked = await withUser(db, user, async (tx) => {
    const joined = await tx.select({ id: communityMemberships.communityId }).from(communityMemberships)
      .where(and(eq(communityMemberships.userId, user), eq(communityMemberships.status, "active"))).limit(250);
    const enrolled = await tx.select({ id: entitlements.resourceId }).from(entitlements)
      .where(and(eq(entitlements.userId, user), inArray(entitlements.resourceType, ["course", "product"]), isNull(entitlements.revokedAt),
        or(isNull(entitlements.validUntil), gt(entitlements.validUntil, sql`now()`)))).limit(250);
    const seed = [...new Set([...joined, ...enrolled].map(r => r.id))];
    return { items: await run(tx, seed), personal: seed.length > 0 };
  });
  return { items: await withCatalogCovers(db, await withCommunityPictures(db, picked.items)), personal: picked.personal };
}
void DiscoverValidationError;
