/**
 * The phone app grid's apps (founder's navigation reference, 19 Dec 2026). The ids are what a person's Home favorites store (home_layouts.favorites, 0257),
 * so the database check and `src/lib/home-layout.ts` use this list; a unit test keeps the SQL and the list equal. People is a dock destination as well
 * and can still be a favorite.
 */
export const ministryAppIds = ["people", "projects", "tasks", "calendar", "finance", "giving", "social", "newsletter", "forms", "communities", "courses", "store", "events", "docs", "files", "website", "reports"] as const;
export type MinistryAppId = typeof ministryAppIds[number];
/** The ministry grid's tools (People is a dock destination, not a tool), in the founder's order. */
export const ministryToolIds = ministryAppIds.filter((id): id is Exclude<MinistryAppId, "people"> => id !== "people");
/** Favorites a person sees before choosing their own: the founder's default order, People, Projects, Finance, Social; the ministry type reorders it (see `defaultFavorites`). */
export const defaultMinistryFavorites: readonly MinistryAppId[] = ["people", "projects", "finance", "social"];
/** Ministry type from onboarding orders the default favorites and tools (founder README, 19 Dec 2026). */
export function defaultFavorites(audience: string | null | undefined): readonly MinistryAppId[] {
  if (audience === "church") return ["people", "calendar", "giving", "communities"];
  if (audience === "ministry_nonprofit") return ["people", "projects", "giving", "finance"];
  if (audience === "evangelist_missionary") return ["people", "projects", "finance", "social"];
  if (audience === "creator") return ["people", "courses", "store", "social"];
  return defaultMinistryFavorites;
}
