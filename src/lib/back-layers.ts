/**
 * Back closes what is open before it leaves the page (browser Back and Android back alike). Each open sheet or dialog is a layer with its own history
 * entry at the same address. Nothing calls history.back() when a layer is closed from the screen: that would race with a navigation started by the same
 * tap. The entry is left behind instead; the next layer reuses it, and a Back from it skips straight past the copy of the page under it.
 */
type Layer = { id: string; close: () => void };
type Entry = { layer?: string; url: string };
export type HistoryLike = { readonly state: unknown; pushState(data: unknown, unused: string): void; replaceState(data: unknown, unused: string): void; back(): void };

const KEY = "harvestLayer";
const idOf = (state: unknown) => (state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] as string | undefined : undefined);

type Replaceable = {
  readonly state: unknown;
  pushState?: (data: unknown, unused: string, url?: string | URL | null) => void;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
};
type HistoryPatch = { listeners: Set<() => void>; pushPatched: boolean };
const patches = new WeakMap<object, HistoryPatch>();

const NEXT_INTERNAL_KEYS = new Set(["__NA", "_N", "__PRIVATE_NEXTJS_INTERNALS_TREE"]);

function withoutNextInternalKeys(state: unknown): Record<string, unknown> | null {
  if (!state || typeof state !== "object" || Array.isArray(state)) return null;
  const kept = Object.entries(state as Record<string, unknown>).filter(([key]) => !NEXT_INTERNAL_KEYS.has(key));
  return kept.length ? Object.fromEntries(kept) : null;
}

/** Merge a patch into an existing history state object without discarding unrelated custom/`harvest*` keys. Next.js internal keys are stripped so `history.pushState`/`replaceState` still syncs `usePathname`/`useSearchParams` (Next.js re-attaches them). */
export function mergedHistoryState(state: unknown, patch?: Record<string, unknown>): Record<string, unknown> | null {
  const base = withoutNextInternalKeys(state);
  if (!base && !patch) return null;
  return { ...(base ?? {}), ...(patch ?? {}) };
}

/** Remove one key from an existing history state object while keeping every other custom/`harvest*` key intact. Next.js internal keys are stripped so `replaceState` still syncs the router. A `harvest*` key is tombstoned with `undefined` so `keepMarks` does not re-add it on same-URL `replaceState`. */
export function withoutHistoryKey(state: unknown, key: string): Record<string, unknown> | null {
  const base = withoutNextInternalKeys(state);
  if (!base) return null;
  const next = { ...base };
  if (key.startsWith("harvest")) {
    if (!(key in next)) return Object.keys(next).length ? next : null;
    next[key] = undefined;
    return next;
  }
  delete next[key];
  return Object.keys(next).length ? next : null;
}

/** Strip active `harvest*` overlay ownership marks and Next.js internal keys while preserving unrelated custom keys when pushing a new page/filter entry. */
export function withoutHarvestMarks(state: unknown): Record<string, unknown> | null {
  const base = withoutNextInternalKeys(state);
  if (!base) return null;
  const kept = Object.entries(base).filter(([key]) => !key.startsWith("harvest"));
  return kept.length ? Object.fromEntries(kept) : null;
}

/** True only when the current history entry carries the exact mark token we pushed, so back() cannot unwind the wrong entry. */
export function historyOwnsMark(state: unknown, key: string, token: string): boolean {
  return Boolean(state && typeof state === "object" && (state as Record<string, unknown>)[key] === token);
}

function stripUndefined(state: unknown): unknown {
  if (!state || typeof state !== "object" || Array.isArray(state)) return state;
  const entries = Object.entries(state as Record<string, unknown>);
  if (!entries.some(([key, value]) => key.startsWith("harvest") && value === undefined)) return state;
  const clean = entries.filter(([key, value]) => !(key.startsWith("harvest") && value === undefined));
  return clean.length ? Object.fromEntries(clean) : null;
}

function ensureHistoryPatch(history: Replaceable, url: () => string): HistoryPatch {
  const existing = patches.get(history);
  if (existing) return existing;
  const entry: HistoryPatch = { listeners: new Set(), pushPatched: false };
  patches.set(history, entry);
  const replace = history.replaceState.bind(history);
  history.replaceState = (data, unused, to) => {
    const before = history.state as Record<string, unknown> | null;
    const here = url(), same = to === undefined || to === null || new URL(to, here).href === here;
    const dataObj = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    const kept = same && before && typeof before === "object" ? Object.entries(before).filter(([key]) => key.startsWith("harvest") && !(dataObj && key in dataObj)) : [];
    const next = kept.length && (!data || dataObj) ? { ...(dataObj ?? {}), ...Object.fromEntries(kept) } : data;
    replace(stripUndefined(next), unused, to);
    for (const listener of entry.listeners) listener();
  };
  return entry;
}

/**
 * The router rewrites the current entry's state (after a refresh, so after most saves) and would drop our marks, leaving an entry nothing knows about and
 * one more dead Back press per save. A rewrite at the same address keeps every `harvest…` mark it does not set itself.
 */
export function keepMarks(history: Replaceable, url: () => string) {
  ensureHistoryPatch(history, url);
}

/**
 * Observe `pushState` and `replaceState` calls through the shared idempotent patch so multiple consumers (e.g. `keepMarks` and `ScrollMemory`)
 * never overwrite or leak each other's wrappers regardless of mount or unmount order.
 */
export function subscribeHistoryChange(history: Replaceable, url: () => string, listener: () => void): () => void {
  const entry = ensureHistoryPatch(history, url);
  if (!entry.pushPatched && typeof history.pushState === "function") {
    const push = history.pushState.bind(history);
    history.pushState = (data, unused, to) => {
      push(data, unused, to);
      for (const notify of entry.listeners) notify();
    };
    entry.pushPatched = true;
  }
  entry.listeners.add(listener);
  return () => { entry.listeners.delete(listener); };
}

export function createBackLayers(history: HistoryLike, url: () => string) {
  const layers: Layer[] = [];
  let here: Entry = { layer: idOf(history.state), url: url() }, serial = 0;
  const alive = (id: string | undefined) => layers.some((layer) => layer.id === id);
  const entry = (id: string) => ({ ...(history.state as object | null), [KEY]: id });
  return {
    /** Registers an open layer; the returned function is called when it closes, by whatever means. */
    open(close: () => void) {
      const layer = { id: `${Date.now().toString(36)}-${++serial}`, close }, current = idOf(history.state);
      // An entry left by a layer that has closed is taken over, so opening and closing never piles entries up.
      if (current && !alive(current)) history.replaceState(entry(layer.id), "");
      else history.pushState(entry(layer.id), "");
      layers.push(layer);
      here = { layer: layer.id, url: url() };
      return () => { const at = layers.indexOf(layer); if (at >= 0) layers.splice(at, 1); };
    },
    /** True while the current entry is one left behind by a layer that has closed: going back over entries has to count it. */
    /** Another owner of history entries has just written one (the Settings pop-up): the current entry is now that one, not the last layer's. */
    sync() { here = { layer: idOf(history.state), url: url() }; },
    onStaleEntry() { const current = idOf(history.state); return !!current && !alive(current); },
    pop(state: unknown) {
      const from = here;
      here = { layer: idOf(state), url: url() };
      const top = layers.at(-1);
      if (top && from.layer === top.id && here.layer !== top.id) {
        // The entry goes back first: a layer that asks before closing (unsaved work) then still has its entry.
        history.pushState(entry(top.id), "");
        here = { layer: top.id, url: url() };
        top.close();
        return;
      }
      // Leaving the entry of a closed layer lands on the same page again: go on to where Back was meant to go.
      if (from.layer && !alive(from.layer) && here.layer !== from.layer && from.url === here.url) history.back();
    },
  };
}

let shared: ReturnType<typeof createBackLayers> | undefined;
export function backLayers() {
  if (!shared) {
    const layers = createBackLayers(window.history, () => window.location.href);
    window.addEventListener("popstate", (event) => layers.pop(event.state));
    shared = layers;
  }
  return shared;
}
