import { Compass, Footprints, Globe, HandHeart, HandHelping, BookOpen, House, LifeBuoy, Megaphone, Music, Shapes, Sparkles, Users, type LucideIcon } from "lucide-react";
import { defineStatusTones } from "./status-tone";
import { discoverCategories, discoverSorts, discoverTypes, legacyDiscoverSorts, type DiscoverType, type ReviewState } from "./discover-taxonomy";

// Pure helpers for the Discover screens (public, owner and staff). No Node imports: client components use this file. Rules live in src/lib/discover.ts and the server.

export type DiscoverCategory = typeof discoverCategories[number];
export type DiscoverSort = typeof discoverSorts[number];
/** The search the page URL carries. Every field is optional; an absent one means "any". `saved` (signed in only) shows just the viewer's saved listings. */
export type DiscoverFilters = { q?: string; type?: DiscoverType; category?: DiscoverCategory; language?: string; free?: boolean; saved?: boolean; sort: DiscoverSort };

export const categoryIcons: Record<DiscoverCategory, LucideIcon> = {
  discipleship: Footprints, prayer: HandHeart, worship: Music, bible_study: BookOpen, outreach: Megaphone, missions: Globe, youth: Sparkles, family: House,
  leadership: Users, service: HandHelping, recovery: LifeBuoy, other: Shapes,
};
export const typeIcons: Record<DiscoverType, LucideIcon> = { community: Users, course: BookOpen, product: Compass };

/** Languages offered in the pickers (ISO 639 codes the server accepts). The label comes from Intl in the viewer's locale. */
export const discoverLanguages = ["en", "es", "pt", "fr", "de", "it", "ro", "ru", "uk", "pl", "ar", "hi", "zh", "ko", "ja", "id", "sw", "tl"] as const;
export function languageName(code: string, locale = "en") {
  try { return new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code; } catch { return code; }
}

export const reviewTone = defineStatusTones({ not_requested: "neutral", pending: "pending", approved: "success", rejected: "danger", suspended: "warning" } satisfies Record<ReviewState, "neutral" | "pending" | "success" | "danger" | "warning">);

const languagePattern = /^[a-z]{2,3}$/;
type RawParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
/** Lenient page-URL parse: an unknown or malformed value is dropped (the page never answers 422 to a hand-edited link). */
export function parseFilters(params: RawParams): DiscoverFilters {
  const q = one(params.q)?.replaceAll("\0", "").trim().slice(0, 80), type = one(params.type), category = one(params.category), language = one(params.language), free = one(params.free), sort = one(params.sort), saved = one(params.saved);
  return {
    ...(q ? { q } : {}),
    ...(discoverTypes.includes(type as DiscoverType) ? { type: type as DiscoverType } : {}),
    ...(discoverCategories.includes(category as DiscoverCategory) ? { category: category as DiscoverCategory } : {}),
    ...(language && languagePattern.test(language) ? { language } : {}),
    ...(free === "1" ? { free: true } : free === "0" ? { free: false } : {}),
    ...(saved === "1" ? { saved: true } : {}),
    sort: discoverSorts.includes(sort as DiscoverSort) ? (sort as DiscoverSort) : (sort && Object.hasOwn(legacyDiscoverSorts, sort) ? legacyDiscoverSorts[sort] : "relevance"),
  };
}
/** Query string for the page URL or the API: defaults (relevance sort) are left out so a clean URL stays clean. */
export function filtersToParams(filters: DiscoverFilters, cursor?: string | null) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.type) params.set("type", filters.type);
  if (filters.category) params.set("category", filters.category);
  if (filters.language) params.set("language", filters.language);
  if (filters.free !== undefined) params.set("free", filters.free ? "1" : "0");
  if (filters.saved) params.set("saved", "1");
  if (filters.sort !== "relevance") params.set("sort", filters.sort);
  if (cursor) params.set("cursor", cursor);
  return params;
}
/** How many filters besides the search, type and sort are active (the badge on the filter button). */
export const activeFilterCount = (filters: DiscoverFilters) => (filters.category ? 1 : 0) + (filters.language ? 1 : 0) + (filters.free !== undefined ? 1 : 0);
export const hasAnyFilter = (filters: DiscoverFilters) => Boolean(filters.q || filters.type || filters.saved) || activeFilterCount(filters) > 0;
/** The filter sheet's fields and Saved cleared (the summary line's Clear); the search words, the type and the sort stay. */
export const clearFilters = ({ q, type, sort }: DiscoverFilters): DiscoverFilters => ({ ...(q ? { q } : {}), ...(type ? { type } : {}), sort });
/** A listing's price line while paid selling is closed: the free label where it is free, else nothing (the card then says it is paid). Never an amount. */
export function listingPrice(item: { free: boolean; priceCents?: number | null; currency?: string | null }, freeLabel: string) {
  return item.free ? freeLabel : null;
}
/** The key the saved set and the bookmark toggles use for one listing. */
export const saveKey = (item: { type: DiscoverType; id: string }) => `${item.type}:${item.id}`;

/** Public page of a listing. Only communities have a public route today; courses and products open the quick look (see docs/acceptance/discover-screens.md P8). */
export const publicHref = (card: { type: DiscoverType; slug: string }) => `/${card.type === "community" ? "communities" : card.type === "course" ? "courses" : "products"}/${card.slug}`;

/** One item in the ministry's own Discover view (`GET /api/workspaces/:id/discover/listings`). */
export type OwnListing = {
  type: DiscoverType; id: string; name: string; published: boolean; optIn: boolean; optInManagedBy: "community_settings" | "listing";
  category: string | null; language: string | null; review: { state: ReviewState; reason: string | null }; listed: boolean; version: number;
  materialChange?: boolean;
};

export type DiscoverListingStatus = {
  badge: ReviewState;
  message: "suspended" | "rejected" | "needsPublished" | "optedOut" | "materialPending" | "pending" | "approved" | "notSynced";
};

/** Resolves the truthful owner-facing Discover status and badge state from eligibility, opt-in, projection presence, review state and material-change hash mismatch. */
export function discoverListingStatus(input: {
  eligible: boolean;
  optIn: boolean;
  listed: boolean;
  reviewState: ReviewState;
  materialChange?: boolean;
}): DiscoverListingStatus {
  if (input.reviewState === "suspended") return { badge: "suspended", message: "suspended" };
  if (input.reviewState === "rejected") return { badge: "rejected", message: "rejected" };
  if (!input.eligible) return { badge: "not_requested", message: "needsPublished" };
  if (!input.optIn) return { badge: "not_requested", message: "optedOut" };
  if (input.materialChange && (input.reviewState === "pending" || input.reviewState === "approved")) {
    return { badge: "pending", message: "materialPending" };
  }
  if (input.reviewState === "pending") return { badge: "pending", message: "pending" };
  if (input.reviewState === "approved") {
    return input.listed ? { badge: "approved", message: "approved" } : { badge: "not_requested", message: "notSynced" };
  }
  return { badge: "not_requested", message: "pending" };
}

/** While paid selling is closed no amount leaves the server with a listing (the price sorts still run in the database). */
export function withoutAmounts<T extends { free: boolean; priceCents?: number | null; currency?: string | null }>(items: T[]): T[] {
  return items.map((item) => item.free ? item : { ...item, priceCents: null, currency: null });
}

/**
 * Merges a refreshed first page from the server into the items currently shown, keeping appended pages intact
 * while applying updates, additions, and removals from the new first page.
 */
export function syncDiscoverItems<T extends { type: DiscoverType; id: string }>(previousInitial: readonly T[], nextInitial: readonly T[], current: readonly T[]): T[] {
  const previousKeys = new Set(previousInitial.map(saveKey));
  const nextKeys = new Set(nextInitial.map(saveKey));
  const appended = current.filter((item) => !previousKeys.has(saveKey(item)) && !nextKeys.has(saveKey(item)));
  return [...nextInitial, ...appended];
}

