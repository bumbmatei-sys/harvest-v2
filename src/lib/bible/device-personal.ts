/** The person's saved verses, reading settings and position, kept on this device under their own key until the server keeps them. */
import { bookByCode } from "./books";
import { bibleDeviceKey, forgetOtherBibleData, type DeviceStorage } from "./device-store";
import { sameChapter } from "./reference";
import { normaliseSettings } from "./settings";
import type { BibleClient, BibleSavedItem, BibleVerse, HighlightColor, LastPosition, ReadingSettings, SavedFilter, VerseRange } from "./types";

/** `refused` are saved items the server would not take: kept here, never sent again. */
type Store = { saved: BibleSavedItem[]; settings: ReadingSettings; last: LastPosition | null; refused?: string[] };
const textOf = (verse: BibleVerse) => verse.segments.map((segment) => segment.text).join("");
const sameRange = (a: VerseRange, b: VerseRange) => sameChapter(a, b) && a.verse === b.verse && (a.endVerse ?? a.verse) === (b.endVerse ?? b.verse);

/** The kinds and words a saved list is narrowed by, newest first. */
export async function matchingSaved(saved: readonly BibleSavedItem[], filter: SavedFilter, getVerses: BibleClient["getVerses"]) {
  const query = filter.query?.trim().toLowerCase() ?? "";
  const items = saved.filter((item) => !filter.kinds?.length || filter.kinds.includes(item.kind)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!query) return items;
  const matches = await Promise.all(items.map(async (item) => {
    // A search also reads the verse's words; when they cannot be fetched, the reference and the reflection are still searched.
    const text = (await getVerses(item.version, item.range).catch(() => [])).map(textOf).join(" ");
    const name = bookByCode(item.range.book)?.name ?? "";
    return `${name} ${item.range.chapter}:${item.range.verse} ${text} ${item.kind === "reflection" ? item.text : ""}`.toLowerCase().includes(query);
  }));
  return items.filter((_, index) => matches[index]);
}

/** The device would not keep the reading settings; the screen says so in the person's own language. */
export class SettingsNotKept extends Error { override name = "SettingsNotKept"; }

/** `owner` is the signed-in person's id (null for a visitor): their data has its own key, and other people's keys on this device are deleted. */
export function createDevicePersonal({ storage, now, owner, getVerses }:
  { storage: DeviceStorage | null; now: () => Date; owner: string | null; getVerses: BibleClient["getVerses"] }) {
  let memory: Store | null = null;
  const storageKey = bibleDeviceKey(owner);
  forgetOtherBibleData(owner, storage);
  const load = (): Store => {
    if (memory) return memory;
    let stored: Partial<Store> = {};
    try { stored = JSON.parse(storage?.getItem(storageKey) ?? "{}") as Partial<Store>; } catch { stored = {}; }
    memory = { saved: Array.isArray(stored.saved) ? stored.saved : [], settings: normaliseSettings(stored.settings), last: stored.last ?? null,
      ...(Array.isArray(stored.refused) ? { refused: stored.refused } : {}) };
    return memory;
  };
  /** False when the device would not keep it (storage full or blocked): the store then lives only as long as this page. */
  const save = (store: Store) => { memory = store; try { storage?.setItem(storageKey, JSON.stringify(store)); return true; } catch { return false; } };
  const id = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const device = {
    /** Saved verses still to be sent, forgetting them once the server has them, and setting aside the ones it refuses. */
    pending: () => { const { saved, refused } = load(); return refused ? saved.filter((item) => !refused.includes(item.id)) : saved; },
    refuse: (ids: readonly string[]) => { if (ids.length) { const store = load(); save({ ...store, refused: [...new Set([...store.refused ?? [], ...ids])] }); } },
    forget: (ids: ReadonlySet<string>) => { const store = load(); save({ ...store, saved: store.saved.filter((item) => !ids.has(item.id)) }); },
  };
  const personal: BibleClient["personal"] = {
    async listSaved(filter: SavedFilter = {}) { return matchingSaved(load().saved, filter, getVerses); },
    async listForChapter(version, ref) {
      return load().saved.filter((item) => item.version === version && sameChapter(item.range, ref));
    },
    async addBookmark(version, range) {
      const store = load(), existing = store.saved.find((item) => item.kind === "bookmark" && item.version === version && sameRange(item.range, range));
      if (existing && existing.kind === "bookmark") return existing;
      const item = { id: id(), kind: "bookmark" as const, version, range, createdAt: now().toISOString() };
      save({ ...store, saved: [...store.saved, item] });
      return item;
    },
    async setHighlight(version, range, color: HighlightColor) {
      const store = load(), others = store.saved.filter((item) => !(item.kind === "highlight" && item.version === version && sameRange(item.range, range)));
      const item = { id: id(), kind: "highlight" as const, version, range, color, createdAt: now().toISOString() };
      save({ ...store, saved: [...others, item] });
      return item;
    },
    async saveReflection(version, range, text, existing) {
      const store = load(), at = now().toISOString(), before = store.saved.find((item) => item.id === existing && item.kind === "reflection");
      const item = { id: before?.id ?? id(), kind: "reflection" as const, version, range, text, createdAt: before?.createdAt ?? at, updatedAt: at };
      save({ ...store, saved: [...store.saved.filter((entry) => entry.id !== item.id), item] });
      return item;
    },
    async remove(target) { const store = load(); save({ ...store, saved: store.saved.filter((item) => item.id !== target) }); },
    async getSettings() { return load().settings; },
    async saveSettings(settings) {
      const store = load(), next = normaliseSettings({ ...store.settings, ...settings });
      // The choice holds for this page either way; the reader is told when the device would not keep it.
      if (!save({ ...store, settings: next })) throw new SettingsNotKept();
      return next;
    },
    async getLastPosition() { return load().last; },
    async saveLastPosition(position) { save({ ...load(), last: position }); },
  };
  return { personal, ...device };
}
