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
/** Ignore popstate events at the same address (for example closing a sheet or dialog via Back). */
export const shouldHandlePop = (lastKey: string, currentKey: string) => currentKey !== lastKey;
/** Ignore scroll events fired by our own clamped restore so the true saved position is not shrunk. */
export const isClampedRestoreScroll = (clamped: { key: string; target: number } | null, key: string, top: number) =>
  clamped !== null && clamped.key === key && top < clamped.target;

export function load(storage: Pick<Storage, "getItem"> | undefined): Positions {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((entry): entry is [string, number] => Array.isArray(entry) && typeof entry[0] === "string" && Number.isFinite(entry[1])).slice(-KEEP) : [];
  } catch { return []; }
}

/** An opaque, non-reversible-enough label for who is signed in, so what this tab remembered is never shown to someone else (U01-09). Not a security hash. */
export function userKey(identity: string | undefined): string {
  let hash = 5381;
  for (let index = 0; index < (identity ?? "").length; index++) hash = ((hash << 5) + hash + (identity as string).charCodeAt(index)) | 0;
  return identity ? `u${(hash >>> 0).toString(36)}` : "anonymous";
}
const USER_KEY = "hv:user", PREFIXES = ["hv:view:", STORAGE_KEY, "hv:tool:"]; // the last is the phone dock's last tool (phone-memory.ts), kept in localStorage
/** When a different person is signed in than the one this tab remembered for, forget the saved scroll positions and list filters. Returns whether it cleared. */
export function adoptUser(storage: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length"> | undefined, key: string): boolean {
  try {
    if (!storage) return false;
    const known = storage.getItem(USER_KEY);
    if (known === key) return false;
    const doomed: string[] = [];
    for (let index = 0; index < storage.length; index++) { const name = storage.key(index); if (name && PREFIXES.some((prefix) => name.startsWith(prefix))) doomed.push(name); }
    for (const name of doomed) storage.removeItem(name);
    storage.setItem(USER_KEY, key);
    return known !== null && doomed.length > 0;
  } catch { return false; }
}

/** Sign-out: forget every saved scroll position, list filter and the remembered person, so the next person in this tab starts clean (U01-09). */
export function forgetRemembered(storage: Pick<Storage, "removeItem" | "key" | "length"> | undefined): void {
  try {
    if (!storage) return;
    const doomed: string[] = [];
    for (let index = 0; index < storage.length; index++) { const name = storage.key(index); if (name && (name === USER_KEY || PREFIXES.some((prefix) => name.startsWith(prefix)))) doomed.push(name); }
    for (const name of doomed) storage.removeItem(name);
  } catch { /* storage unavailable: nothing was kept */ }
}
