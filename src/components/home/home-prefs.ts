import type { HomePrefs } from "@/lib/home-apps";

/**
 * The one seam (scope: the ministry's id, or null on the personal Home) between the Home body and where a person's Favorites and folded groups are kept. The store is the shell work's (`favorites` and
 * `collapsedGroups` in the home layout, UI rework R1); until it lands on the integration branch this keeps the choice for the page's lifetime only.
 * Replace the body with that store's request; nothing else in the Home body changes.
 */
export async function saveHomePrefs(scope: string | null, prefs: Partial<HomePrefs>): Promise<void> {
  void scope; void prefs;
}
