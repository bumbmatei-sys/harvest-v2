import type { DestinationId, UnifiedNavigation } from "./unified-navigation";

/**
 * The last section a person opened in each destination, per ministry (founder direction: "remember the last section per destination"). A convenience
 * only: storage can be blocked or empty, and the menu works without it. It holds section ids, never URLs, so a stored value cannot send anyone anywhere.
 */
export type LastSections = Partial<Record<DestinationId, string>>;
const destinations: readonly DestinationId[] = ["home", "connect", "inbox", "publish", "manage"];
/** `owner` is the ministry and person together (`tenant.user`), so two people on one device do not share a memory. */
export const lastSectionKey = (owner: string) => `harvest.nav.last.${owner}`;

export function parseLastSections(value: string | null | undefined): LastSections {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const result: LastSections = {};
    for (const destination of destinations) {
      const section = (parsed as Record<string, unknown>)[destination];
      if (typeof section === "string" && /^[a-zA-Z]{1,24}$/.test(section)) result[destination] = section;
    }
    return result;
  } catch { return {}; }
}
/** The memory after visiting the open section; the same object when nothing changes (so a store can skip the write). */
export function withVisited(last: LastSections, nav: Pick<UnifiedNavigation, "destination" | "section">): LastSections {
  if (!nav.destination || !nav.section || last[nav.destination.id] === nav.section.id) return last;
  return { ...last, [nav.destination.id]: nav.section.id };
}

// External store: storage first, an in-memory copy when storage is blocked, so the memory still holds for the session. The snapshot is the raw
// string, which is stable between reads (an object would re-render forever).
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
export function readLastSections(tenantId: string, storage?: Pick<Storage, "getItem">): string {
  try { return (storage ?? window.localStorage).getItem(lastSectionKey(tenantId)) ?? memory.get(tenantId) ?? ""; } catch { return memory.get(tenantId) ?? ""; }
}
export function writeLastSections(tenantId: string, last: LastSections, storage?: Pick<Storage, "setItem">) {
  const value = JSON.stringify(last);
  memory.set(tenantId, value);
  try { (storage ?? window.localStorage).setItem(lastSectionKey(tenantId), value); } catch { /* private window or blocked storage */ }
  listeners.forEach((listener) => listener());
}
export function subscribeLastSections(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}
