/**
 * Where the person was reading, per address (founder, 22 Dec 2026: Back returns to the reading place). The reader loads its text after the page is
 * there, so the browser cannot put the position back itself. A place is the chapter at the top and how far into it, in this tab only; the "hv:view:"
 * prefix is forgotten on sign-out with the other remembered views (scroll-memory.ts).
 */
export type ReadingPlace = { chapter: string; offset: number };
const KEY = "hv:view:bible-place", KEEP = 10;
type Store = Pick<Storage, "getItem" | "setItem">;

function load(storage: Store): [string, ReadingPlace][] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((entry): entry is [string, ReadingPlace] => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1]?.chapter === "string" && Number.isFinite(entry[1]?.offset)) : [];
  } catch { return []; }
}
export function savePlace(storage: Store, address: string, place: ReadingPlace) {
  try { storage.setItem(KEY, JSON.stringify([...load(storage).filter(([key]) => key !== address), [address, place]].slice(-KEEP))); } catch { /* a convenience only */ }
}
export const placeAt = (storage: Store, address: string) => load(storage).find(([key]) => key === address)?.[1] ?? null;
