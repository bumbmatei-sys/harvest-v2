// Pure Discover constants shared by the server rules (src/lib/discover.ts) and the screens. No Node imports: client components may use this file.
export const discoverTypes = ["community", "course", "product"] as const;
export type DiscoverType = typeof discoverTypes[number];
/** The one order of Discover's chips, menu and sections, after "All" (founder: courses, communities, coaching, products). Coaching joins after Communities once it has listings. */
export const discoverOrder = ["course", "community", "product", "events"] as const;
/** The listing types in that same order. */
export const discoverTypeOrder = ["course", "community", "product"] as const satisfies readonly DiscoverType[];
export const discoverCategories = ["discipleship", "prayer", "worship", "bible_study", "outreach", "missions", "youth", "family", "leadership", "service", "recovery", "other"] as const;
export const reviewStates = ["not_requested", "pending", "approved", "rejected", "suspended"] as const;
export type ReviewState = typeof reviewStates[number];
export const reportReasons = ["spam", "inappropriate", "misleading", "impersonation", "other"] as const;
export const discoverSorts = ["relevance", "newest", "price_asc", "price_desc"] as const;
export type DiscoverSortKey = typeof discoverSorts[number];
/** Sorts that older links may still carry (founder, 4 Dec 2026: the name sort left the menu). They open as relevance rather than failing. */
export const legacyDiscoverSorts: Readonly<Record<string, DiscoverSortKey>> = { name: "relevance" };
export const discoverPageSize = 24;
export const maxDiscoverOffset = 960;
