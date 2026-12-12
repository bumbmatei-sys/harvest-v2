/**
 * FIXTURE ADAPTER (test and demo only). Implements `BibleClient` without a server: the text is the tiny KJV sample in ./fixture/kjv-sample.ts and the
 * personal data (bookmarks, highlights, reflections, reading settings, last position) is kept in this browser's local storage, or in memory when
 * storage is unavailable. It is replaced by the server adapter once the Bible routes exist; the screens do not change.
 */
import { BIBLE_BOOKS, bookByCode } from "./books";
import { bibleDeviceKey, deviceStorage, forgetOtherBibleData, type DeviceStorage } from "./device-store";
import { KJV_SAMPLE } from "./fixture/kjv-sample";
import { adjacentChapter, chapterKey, DEFAULT_VERSION, rangeHas, sameChapter } from "./reference";
import type {
  BibleBook, BibleChapter, BibleClient, BibleLanguageGroup, BibleSavedItem, BibleSearchHit, BibleVerse, ChapterRef, HighlightColor, LastPosition,
  ReadingSettings, SavedFilter, VerseRange,
} from "./types";
import { DEFAULT_READING_SETTINGS, normaliseSettings } from "./settings";

/** The versions the founder chose for launch (12 Dec 2026). Only KJV has fixture text. */
export const FIXTURE_VERSIONS: readonly BibleLanguageGroup[] = [{
  code: "en", name: "English", localName: "English", versions: [
    { code: "BSB", name: "Berean Standard Bible", language: "en", licence: { name: "Public domain", url: null }, attribution: "The Berean Standard Bible" },
    { code: "WEB", name: "World English Bible", language: "en", licence: { name: "Public domain", url: null }, attribution: "World English Bible" },
    { code: "KJV", name: "King James Version", language: "en", licence: { name: "Public domain (Crown rights in the United Kingdom)", url: null }, attribution: "King James Version (1769)" },
  ],
}];
const textOf = (verse: BibleVerse) => verse.segments.map((segment) => segment.text).join("");

type Store = { saved: BibleSavedItem[]; settings: ReadingSettings; last: LastPosition | null };

/** `owner` is the signed-in person's id (null for a visitor): their data has its own key, and other people's keys on this device are deleted. */
export function createFixtureBibleClient(storage: DeviceStorage | null = deviceStorage(), now = () => new Date(), owner: string | null = null): BibleClient {
  let memory: Store | null = null;
  const storageKey = bibleDeviceKey(owner);
  forgetOtherBibleData(owner, storage);
  const load = (): Store => {
    if (memory) return memory;
    let stored: Partial<Store> = {};
    try { stored = JSON.parse(storage?.getItem(storageKey) ?? "{}") as Partial<Store>; } catch { stored = {}; }
    memory = { saved: Array.isArray(stored.saved) ? stored.saved : [], settings: normaliseSettings(stored.settings), last: stored.last ?? null };
    return memory;
  };
  const save = (store: Store) => { memory = store; try { storage?.setItem(storageKey, JSON.stringify(store)); } catch { /* memory only */ } };
  const id = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const versionExists = (version: string) => FIXTURE_VERSIONS.some((group) => group.versions.some((item) => item.code === version));
  const verses = (version: string, ref: ChapterRef) => version === "KJV" ? KJV_SAMPLE[chapterKey(ref)] ?? null : null;
  const book = (code: string): BibleBook | null => { const meta = bookByCode(code); return meta ? { code: meta.code, name: meta.name, testament: meta.testament, chapters: meta.chapters } : null; };

  return {
    source: "fixture",
    async listVersions() { return FIXTURE_VERSIONS; },
    async listBooks(version) { return versionExists(version) ? BIBLE_BOOKS.map((meta) => book(meta.code)!) : []; },
    async getChapter(version, ref) {
      const text = verses(version, ref), meta = book(ref.book);
      if (!text || !meta) return null;
      const chapter: BibleChapter = { version, book: meta, chapter: ref.chapter, verses: text, previous: adjacentChapter(ref, -1), next: adjacentChapter(ref, 1) };
      return chapter;
    },
    async getVerses(version, range) {
      return (verses(version, range) ?? []).filter((verse) => rangeHas(range, range, verse.number));
    },
    async search(version, query, options = {}) {
      const words = query.toLowerCase().match(/[a-z']+/g) ?? [];
      if (!words.length || version !== "KJV") return { hits: [], total: 0, nextCursor: null };
      const hits: BibleSearchHit[] = [];
      for (const [key, chapter] of Object.entries(KJV_SAMPLE)) {
        const [code, number] = key.split(".");
        for (const verse of chapter) {
          const text = textOf(verse), lower = text.toLowerCase();
          const marks: [number, number][] = [];
          // Every word must start a word in the verse (a simple stand-in for the server's English stemming).
          const found = words.every((word) => {
            const pattern = new RegExp(`\\b${word.replace(/[^a-z']/g, "")}[a-z']*`, "g");
            let match: RegExpExecArray | null, any = false;
            while ((match = pattern.exec(lower))) { marks.push([match.index, match.index + match[0].length]); any = true; }
            return any;
          });
          if (found) hits.push({ reference: { book: code, chapter: Number(number), verse: verse.number }, snippet: { text, marks: marks.sort((a, b) => a[0] - b[0]) } });
        }
      }
      const limit = options.limit ?? 20, start = Number(options.cursor ?? 0) || 0;
      const page = hits.slice(start, start + limit);
      return { hits: page, total: hits.length, nextCursor: start + limit < hits.length ? String(start + limit) : null };
    },
    personal: {
      async listSaved(filter: SavedFilter = {}) {
        const query = filter.query?.trim().toLowerCase() ?? "";
        return [...load().saved].filter((item) => !filter.kinds?.length || filter.kinds.includes(item.kind))
          .filter((item) => {
            if (!query) return true;
            const text = (verses(item.version, item.range) ?? []).filter((verse) => rangeHas(item.range, item.range, verse.number)).map(textOf).join(" ");
            const name = bookByCode(item.range.book)?.name ?? "";
            return `${name} ${item.range.chapter}:${item.range.verse} ${text} ${item.kind === "reflection" ? item.text : ""}`.toLowerCase().includes(query);
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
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
      async saveSettings(settings) { const store = load(), next = normaliseSettings({ ...store.settings, ...settings }); save({ ...store, settings: next }); return next; },
      async getLastPosition() { return load().last; },
      async saveLastPosition(position) { save({ ...load(), last: position }); },
    },
  };
}
const sameRange = (a: VerseRange, b: VerseRange) => sameChapter(a, b) && a.verse === b.verse && (a.endVerse ?? a.verse) === (b.endVerse ?? b.verse);
export { DEFAULT_READING_SETTINGS, DEFAULT_VERSION };
