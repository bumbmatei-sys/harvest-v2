/**
 * Where each list was scrolled to (U01-09). The shell scrolls inside `#main-content`, not the window, so the browser's own restoring on Back does not reach it.
 * Positions are kept per address (path and query) in memory and in sessionStorage (this tab only, gone when it closes), at most KEEP of them, newest last.
 */
export const KEEP = 40;
export const STORAGE_KEY = "hv:scroll";
export type Positions = [string, number][];

export function remember(positions: Positions, key: string, top: number): Positions {
  const without = positions.filter(([existing]) => existing !== key);
  return [...without, [key, Math.max(0, Math.round(top))] as [string, number]].slice(-KEEP);
}
export const recall = (positions: Positions, key: string) => positions.find(([existing]) => existing === key)?.[1] ?? null;
/** Whether the page has grown tall enough to scroll to `top` (its content may still be streaming in). */
export const reachable = (top: number, scrollHeight: number, clientHeight: number) => scrollHeight - clientHeight >= top;

export function load(storage: Pick<Storage, "getItem"> | undefined): Positions {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((entry): entry is [string, number] => Array.isArray(entry) && typeof entry[0] === "string" && Number.isFinite(entry[1])).slice(-KEEP) : [];
  } catch { return []; }
}
