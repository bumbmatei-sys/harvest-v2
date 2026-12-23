/** The Bible screens' data: the public text routes, and for a signed-in person their own saved verses. */
import { bookByCode } from "./books";
import { deviceStorage, type DeviceStorage } from "./device-store";
import { createDevicePersonal } from "./device-personal";
import { createAccountPersonal } from "./account-personal";
import type { BibleBook, BibleClient, BibleLanguageGroup, BibleSearchPage, BibleVerse, ChapterRef, VerseSegment } from "./types";

/** The text could not be read (offline, rate limited or a server fault). Screens offer to try again. */
export class BibleUnavailableError extends Error {
  constructor() { super("BIBLE_UNAVAILABLE"); this.name = "BibleUnavailableError"; }
}

type ApiVerse = { verse: number; text: string; headings: string[] | null; italics: { start: number; end: number }[] | null };
type ApiVersion = { code: string; name: string; licenseName: string; licenseUrl: string; attributionText: string };

function toVerse({ verse, text, headings, italics }: ApiVerse): BibleVerse {
  const segments: VerseSegment[] = [];
  let at = 0;
  for (const { start, end } of italics ?? []) {
    if (start > at) segments.push({ text: text.slice(at, start) });
    segments.push({ text: text.slice(start, end), added: true });
    at = end;
  }
  if (at < text.length) segments.push({ text: text.slice(at) });
  return { number: verse, segments, ...(headings?.length ? { heading: headings.join(" ") } : {}) };
}
const toBook = (code: string, name: string, chapters: number): BibleBook => ({ code, name, testament: bookByCode(code)?.testament ?? "old", chapters });

export function createServerBibleClient({ fetcher = (input, init) => fetch(input, init), storage = deviceStorage(), now = () => new Date(), owner = null, onTooLong }:
  { fetcher?: typeof fetch; storage?: DeviceStorage | null; now?: () => Date; owner?: string | null; onTooLong?: () => void } = {}): BibleClient {
  /** null when the server has nothing at that address. */
  async function read<T>(route: string, query: Record<string, string> = {}): Promise<T | null> {
    let response: Response;
    try {
      response = await fetcher(`/api/bible/${route}?${new URLSearchParams(query)}`);
      if (response.status === 404 || response.status === 400) return null;
      if (!response.ok) throw new BibleUnavailableError();
      return await response.json() as T;
    } catch { throw new BibleUnavailableError(); }
  }
  const getVerses: BibleClient["getVerses"] = async (version, range) => {
    const at = (verse: number) => `${range.book}.${range.chapter}.${verse}`;
    const found = await read<{ verses: ApiVerse[] }>("verses", { version, start: at(range.verse), end: at(range.endVerse ?? range.verse) });
    return found?.verses.map(toVerse) ?? [];
  };

  const device = createDevicePersonal({ storage, now, owner, getVerses });

  return {
    source: "server",
    async listVersions() {
      const found = await read<{ languages: { code: string; name: string; versions: ApiVersion[] }[] }>("versions");
      return (found?.languages ?? []).map(({ code, name, versions }): BibleLanguageGroup => ({
        code, name, localName: name, versions: versions.map((version) => ({ code: version.code, name: version.name, language: code,
          licence: { name: version.licenseName, url: version.licenseUrl }, attribution: version.attributionText })),
      }));
    },
    async listBooks(version) {
      const found = await read<{ books: { code: string; name: string; chapters: number[] }[] }>("books", { version });
      return found?.books.map((book) => toBook(book.code, book.name, book.chapters.length)) ?? [];
    },
    async getChapter(version, ref: ChapterRef) {
      const found = await read<{ bookName: string; verses: ApiVerse[]; previous: ChapterRef | null; next: ChapterRef | null }>(
        "chapter", { version, book: ref.book, chapter: String(ref.chapter) });
      if (!found) return null;
      return { version, book: toBook(ref.book, found.bookName, bookByCode(ref.book)?.chapters ?? ref.chapter), chapter: ref.chapter,
        verses: found.verses.map(toVerse), previous: found.previous, next: found.next };
    },
    getVerses,
    async search(version, query, options = {}): Promise<BibleSearchPage> {
      const q = query.trim().slice(0, 100);
      const none = { hits: [], total: 0, nextCursor: null };
      if (!q) return none;
      const found = await read<{ total: number; next: string | null; items: { book: string; chapter: number; verse: number; snippet: string; marks: [number, number][] }[] }>(
        "search", { version, q, limit: String(options.limit ?? 20), ...(options.cursor ? { after: options.cursor } : {}) });
      if (!found) return none;
      return { total: found.total, nextCursor: found.next,
        hits: found.items.map(({ book, chapter, verse, snippet, marks }) => ({ reference: { book, chapter, verse }, snippet: { text: snippet, marks } })) };
    },
    personal: owner ? createAccountPersonal({ fetcher, device, getVerses, onTooLong }) : device.personal,
  };
}
