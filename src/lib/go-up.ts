import { navigationBlocked } from "../hooks/use-unsaved-changes-guard";
import { stepsDown } from "./history-steps";

export { stepsBack } from "./history-steps";

/**
 * "Up" on the phone (founder, 26 Dec 2026): a back arrow goes from a record to its list and from a list to Home, never back into a record just left.
 * Where the page under this one is already where "up" leads, history goes back to it (the list keeps its scroll and filters); otherwise the current entry
 * is replaced, so neither the arrow nor the phone's back gesture can bounce between a list and a record.
 */

/** Addresses above a page that have no page of their own (`*` is one segment). tests/unit/go-up.test.ts keeps this in step with src/app. */
export const NOT_PAGES = [
  "/account", "/account/bible", "/account/communities/manage", "/account/events/*", "/account/preferences/apps", "/account/resources/*", "/account/trips", "/account/trips/*",
  "/workspaces/*", "/workspaces/*/bookings/meetings", "/workspaces/*/campaigns/*/connect/*", "/workspaces/*/communities/*", "/workspaces/*/communities/*/points/challenges",
  "/workspaces/*/communities/joined", "/workspaces/*/connect", "/workspaces/*/crm", "/workspaces/*/crm/deals", "/workspaces/*/crm/people/*/statements",
  "/workspaces/*/crm/settings", "/workspaces/*/discover/communities", "/workspaces/*/discover/courses", "/workspaces/*/discover/products",
  "/workspaces/*/giving", "/workspaces/*/giving/gifts/*", "/workspaces/*/social", "/workspaces/*/social/ads/leads/forms",
];
const missing = NOT_PAGES.map((pattern) => new RegExp(`^${pattern.replaceAll("*", "[^/]+")}$`));

/** Pages whose address says nothing about where they belong, and the section page each one is part of. */
const PARENTS: Record<string, string> = {
  "social/compose": "social/planner", "crm/settings/fields": "crm/people", "crm/settings/pipelines": "crm/pipelines", "giving/ways-to-give": "giving/gifts",
};

/** The page one level up. `query` is the current one: a task list opened from Task lists goes back to Task lists. */
export function upPath(pathname: string, query?: { get(name: string): string | null }): string {
  const ministry = /^\/workspaces\/[^/]+/.exec(pathname)?.[0];
  if (ministry && pathname === `${ministry}/crm/tasks` && query?.get("project")) return `${pathname}/lists`;
  // A deal has no list of its own: deals live on the pipelines board.
  if (ministry && pathname.startsWith(`${ministry}/crm/deals/`)) return `${ministry}/crm/pipelines`;
  const own = ministry ? PARENTS[pathname.slice(ministry.length + 1)] : undefined;
  if (own) return `${ministry}/${own}`;
  const parts = pathname.split("/").filter(Boolean);
  while (parts.pop() !== undefined) {
    const above = `/${parts.join("/")}`;
    if (ministry && above === ministry) break;
    if (!missing.some((pattern) => pattern.test(above))) return above;
  }
  return ministry && pathname !== `${ministry}/home` ? `${ministry}/home` : "/";
}

/**
 * Goes up to `href`. Without the browser's Navigation API (older browsers) it always replaces. A page with unsaved changes asks first: history steps reach
 * its guard by themselves, a replace does not. `saved` is for a screen that has just saved, before its guard has heard; `exact` for somewhere pressed.
 */
export function goUp(router: { replace(href: string): void }, href: string, { saved = false, exact = false } = {}) {
  const steps = stepsDown(href, exact);
  if (steps > 0) window.history.go(-steps);
  else if (saved || !navigationBlocked(href)) router.replace(href);
}
