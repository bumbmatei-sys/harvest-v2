import { screensOpen } from "./staging-screens";

/**
 * The unified menu (five destinations on both devices; founder direction 17 Dec 2026): on in local development, tests and the staging Worker, off on
 * the production Worker until the founder approves it. Approval is setting HARVEST_UNIFIED_NAV=enabled there; HARVEST_UNIFIED_NAV=disabled is the
 * emergency switch back to the earlier menus everywhere. No route, permission or data changes with the switch: it only chooses the menu.
 */
export function unifiedNavEnabled(env: Record<string, string | undefined> = process.env) {
  if (env.HARVEST_UNIFIED_NAV === "disabled") return false;
  return screensOpen(env) || env.HARVEST_UNIFIED_NAV === "enabled";
}
