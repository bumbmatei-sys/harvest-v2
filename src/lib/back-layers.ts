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

type Replaceable = { readonly state: unknown; replaceState(data: unknown, unused: string, url?: string | URL | null): void };
const marked = new WeakSet<object>();
/**
 * The router rewrites the current entry's state (after a refresh, so after most saves) and would drop our marks, leaving an entry nothing knows about and
 * one more dead Back press per save. A rewrite at the same address keeps every `harvest…` mark it does not set itself.
 */
export function keepMarks(history: Replaceable, url: () => string) {
  if (marked.has(history)) return;
  marked.add(history);
  const replace = history.replaceState.bind(history);
  history.replaceState = (data, unused, to) => {
    const before = history.state as Record<string, unknown> | null;
    const here = url(), same = to === undefined || to === null || new URL(to, here).href === here;
    const kept = same && before && typeof before === "object" ? Object.entries(before).filter(([key]) => key.startsWith("harvest") && !(data && typeof data === "object" && key in data)) : [];
    replace(kept.length ? { ...(data as object | null), ...Object.fromEntries(kept) } : data, unused, to);
  };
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
