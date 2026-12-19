/**
 * What the phone dock remembers on this device for one person (founder's navigation reference, 19 Dec 2026): the last tool opened in each mode (the dock's
 * fourth button), and the personal app's pinned favorites (the ministry's live in the Home layout, 0257). Keys start with `hv:` so sign-out forgets them
 * (`forgetRemembered`, scroll-memory.ts). Private windows and blocked storage fall back to nothing remembered.
 */
export const TOOL_PREFIX = "hv:tool:", FAVORITES_PREFIX = "hv:favs:";
export type DockMode = "ministry" | "personal";
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | undefined => { try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; } };
export const toolKey = (user: string, mode: DockMode) => `${TOOL_PREFIX}${user}:${mode}`;
export const favoritesKey = (user: string) => `${FAVORITES_PREFIX}${user}:personal`;
export const PHONE_MEMORY_EVENT = "harvest-phone-memory";

export function readLastTool(user: string, mode: DockMode, storage: Store | undefined = local()): string | null {
  try { return storage?.getItem(toolKey(user, mode)) ?? null; } catch { return null; }
}
export function writeLastTool(user: string, mode: DockMode, tool: string, storage: Store | undefined = local()): void {
  try { if (storage && storage.getItem(toolKey(user, mode)) !== tool) { storage.setItem(toolKey(user, mode), tool); window.dispatchEvent(new Event(PHONE_MEMORY_EVENT)); } } catch { /* nothing is remembered */ }
}
export function readPersonalFavorites(user: string, allowed: readonly string[], storage: Store | undefined = local()): string[] | null {
  try {
    const raw = storage?.getItem(favoritesKey(user));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === "string" && allowed.includes(id)))] : null;
  } catch { return null; }
}
export function writePersonalFavorites(user: string, ids: readonly string[], storage: Store | undefined = local()): void {
  try { storage?.setItem(favoritesKey(user), JSON.stringify(ids)); window.dispatchEvent(new Event(PHONE_MEMORY_EVENT)); } catch { /* nothing is remembered */ }
}
