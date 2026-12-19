import type { Audience } from "./audience";

/**
 * The apps a ministry member can pin to their Home Favorites (UI rework R2; the founder's navigation reference). Each id is a navigation entry id
 * (`navEntries`), so the label, icon, route and the permission, feature and area checks all come from the one registry; a person never sees an app
 * they cannot open. The list and its order are the reference's app list, mapped to the real screens.
 */
export const ministryHomeAppIds = ["people", "tasks", "calendar", "ledger", "fundraising", "planner", "newsletterCampaigns", "crmForms", "communities",
  "courses", "products", "events", "documents", "files", "crmReports"] as const;
export const maxHomeFavorites = 8;

/** What a ministry sees before choosing: the reference's four, shaped by the ministry type chosen in onboarding. */
const defaults: Record<Audience, readonly string[]> = {
  church: ["people", "events", "tasks", "fundraising"],
  ministry_nonprofit: ["people", "fundraising", "tasks", "ledger"],
  evangelist_missionary: ["people", "planner", "newsletterCampaigns", "tasks"],
  creator: ["courses", "products", "communities", "planner"],
};
const fallbackFavorites: readonly string[] = ["people", "tasks", "ledger", "planner"];

/** The Favorites to show: the person's saved choice, else the type's defaults, limited to apps they can open and to `maxHomeFavorites`. */
export function resolveHomeFavorites(available: readonly string[], saved: readonly string[] | null, audience: Audience | null | undefined): string[] {
  const usable = (id: string) => available.includes(id);
  const chosen = (saved ?? []).filter(usable);
  if (saved !== null && saved !== undefined) return [...new Set(chosen)].slice(0, maxHomeFavorites);
  const base = (audience ? defaults[audience] : fallbackFavorites).filter(usable);
  return base.length > 0 ? base : available.slice(0, 4);
}

export const homeGroupIds = ["favorites", "myWork", "activeProjects", "recent", "pinned", "continueLearning", "myCommunities", "upcomingEvents", "recentlySaved"] as const;
export type HomeGroupId = typeof homeGroupIds[number];
/** The saved shape (R1's `favorites` and `collapsedGroups` in the home layout): null favorites keep the type's defaults. */
export type HomePrefs = { favorites: string[] | null; collapsedGroups: HomeGroupId[] };
export const defaultHomePrefs: HomePrefs = { favorites: null, collapsedGroups: [] };
