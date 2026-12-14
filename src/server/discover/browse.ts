import "server-only";
import { getDb } from "../../db/client";
import { changedThisWeek, fillShelf, freeShelfUseful, shelfSize, shelvesAllowed } from "../../lib/discover-shelves";
import { filtersToParams, type DiscoverFilters } from "../../lib/discover-ui";
import type { DiscoverPage, DiscoverShelves } from "../../components/discover/discover-browser";
import { discoverRouteDeps } from "./gate";
import { recommendDiscover, searchDiscover } from "./public";
import { listDiscoverSaveKeys } from "./saves";

export type DiscoverBrowse = { initial: DiscoverPage; failed: boolean; savedKeys: readonly string[]; shelves: DiscoverShelves };

/**
 * What the Discover browser shows for one search: the first page, the viewer's saves and the shelves. Shared by the free app's /discover and the
 * ministry app's Discover (/workspaces/:id/discover), so both read exactly the same sanitized, approved listings. `limited` is the caller's
 * per-visitor budget answer: over it nothing is read.
 */
export async function loadDiscoverBrowse(filters: DiscoverFilters, user: string | null, limited: boolean): Promise<DiscoverBrowse> {
  const db = getDb(), deps = discoverRouteDeps();
  let initial: DiscoverPage = { items: [], facets: { community: 0, course: 0, product: 0 }, next: null }, failed = limited;
  // The viewer's saves mark the bookmarks; a failed read shows them unmarked, never an error. Speed (Phase 8, 14 Dec): read together with the grid.
  const [search, savedKeys] = await Promise.all([
    limited ? null : searchDiscover(db, filtersToParams(filters), deps, user).catch(() => { failed = true; return null; }),
    user && !limited ? listDiscoverSaveKeys(db, user, deps).catch(() => []) : [],
  ]);
  if (search) initial = search;
  // Shelves (Picks, New this week, Free to start) show on the plain browse view only (a type chip is allowed), and only when the view holds enough listings that they do
  // not just repeat the grid (src/lib/discover-shelves.ts). Picks is C20's recommendation (approved public listings; for a signed-in person, ranked by what they joined).
  // A failed shelf read hides that shelf, never the page.
  let shelves: DiscoverShelves = { picks: [], personal: false, newest: [], free: [] };
  const total = filters.type ? initial.facets[filters.type] : initial.facets.community + initial.facets.course + initial.facets.product;
  if (!limited && !failed && shelvesAllowed(filters, total)) {
    const [picks, newest, free] = await Promise.all([
      recommendDiscover(db, user, filters.type, deps, shelfSize).catch(() => null),
      searchDiscover(db, filtersToParams({ ...filters, sort: "newest" }), deps).catch(() => null),
      searchDiscover(db, filtersToParams({ ...filters, free: true }), deps).catch(() => null),
    ]);
    const freeTotal = free ? (filters.type ? free.facets[filters.type] : free.facets.community + free.facets.course + free.facets.product) : 0;
    shelves = {
      picks: fillShelf(picks?.items ?? []), personal: picks?.personal ?? false,
      newest: fillShelf(changedThisWeek(newest?.items ?? [])),
      free: free && freeShelfUseful(freeTotal, total) ? fillShelf(free.items) : [],
    };
  }
  return { initial, failed, savedKeys, shelves };
}
