import { BIBLE_BOOKS, bookByCode, type BibleBookMeta } from "./books";
import type { ChapterRef, VerseRange } from "./types";

/** The chapter the reader opens on when there is no saved position. */
export const DEFAULT_CHAPTER: ChapterRef = { book: "JHN", chapter: 1 };
export const DEFAULT_VERSION = "KJV";

const normal = (value: string) => value.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
const names = new Map<string, BibleBookMeta>();
for (const book of BIBLE_BOOKS) {
  for (const key of [book.code, book.name, ...(book.aliases ?? [])]) names.set(normal(key), book);
}
/** A book from its code, English name or a common abbreviation ("Jn", "1 Cor", "Ps"). */
export function findBook(value: string): BibleBookMeta | null {
  const key = normal(value);
  return names.get(key) ?? names.get(key.replace(/^([123]) ?/, "$1 ")) ?? names.get(key.replace(/^([123]) /, "$1")) ?? null;
}

/**
 * Reads a typed reference: "John 1", "John 1:5", "Jn 1:1-14", "1 Cor 13:4–7", "Ps 23". A bare book opens its first chapter. Returns null for
 * anything that is not a real book, chapter or verse order. Verse numbers are not checked against a chapter's length (that needs the text).
 */
export function parseReference(input: string): (ChapterRef & { verse?: number; endVerse?: number }) | null {
  const match = /^\s*((?:[123]\s*)?[a-z][a-z .]*?)\s*(?:(\d{1,3})(?:\s*[:.]\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?)?\s*$/i.exec(input);
  if (!match) return null;
  const book = findBook(match[1]);
  if (!book) return null;
  const chapter = match[2] ? Number(match[2]) : 1;
  if (chapter < 1 || chapter > book.chapters) return null;
  const verse = match[3] ? Number(match[3]) : undefined, endVerse = match[4] ? Number(match[4]) : undefined;
  if (verse !== undefined && verse < 1) return null;
  if (endVerse !== undefined && (verse === undefined || endVerse < verse)) return null;
  return { book: book.code, chapter, ...(verse !== undefined ? { verse } : {}), ...(endVerse !== undefined && endVerse !== verse ? { endVerse } : {}) };
}

/** "John 1", "John 1:5", "John 1:1–14" (en dash). Unknown codes print as given. */
export function formatReference(ref: ChapterRef & { verse?: number; endVerse?: number }): string {
  // One chapter of the book of Psalms is a psalm ("Psalm 117"); the book itself stays "Psalms".
  const name = ref.book === "PSA" ? "Psalm" : bookByCode(ref.book)?.name ?? ref.book;
  if (ref.verse === undefined) return `${name} ${ref.chapter}`;
  return `${name} ${ref.chapter}:${ref.verse}${ref.endVerse && ref.endVerse !== ref.verse ? `–${ref.endVerse}` : ""}`;
}

/** The address form of a chapter, `JHN.1`, used in reader links. */
export const chapterKey = (ref: ChapterRef) => `${ref.book}.${ref.chapter}`;
export function parseChapterKey(value: string | null | undefined): ChapterRef | null {
  const match = /^([1-3]?[A-Z]{2,3})\.(\d{1,3})$/.exec(value ?? "");
  const book = match ? bookByCode(match[1]) : null;
  if (!match || !book) return null;
  const chapter = Number(match[2]);
  return chapter >= 1 && chapter <= book.chapters ? { book: book.code, chapter } : null;
}

/** The reader's address for a version, chapter and optional verse. */
export function readerHref(version: string, ref: ChapterRef, verse?: number): string {
  const params = new URLSearchParams({ v: version, ref: chapterKey(ref) });
  if (verse) params.set("verse", String(verse));
  return `/bible?${params.toString()}`;
}

/** The canonical next and previous chapter, across book boundaries; null past Revelation 22 or before Genesis 1. */
export function adjacentChapter(ref: ChapterRef, step: 1 | -1): ChapterRef | null {
  const index = BIBLE_BOOKS.findIndex((book) => book.code === ref.book);
  if (index < 0) return null;
  const book = BIBLE_BOOKS[index], chapter = ref.chapter + step;
  if (chapter >= 1 && chapter <= book.chapters) return { book: book.code, chapter };
  const other = BIBLE_BOOKS[index + step];
  return other ? { book: other.code, chapter: step === 1 ? 1 : other.chapters } : null;
}

/** True when `range` covers `verse` of the same chapter. */
export function rangeHas(range: VerseRange, ref: ChapterRef, verse: number) {
  return range.book === ref.book && range.chapter === ref.chapter && verse >= range.verse && verse <= (range.endVerse ?? range.verse);
}
export const sameChapter = (a: ChapterRef, b: ChapterRef) => a.book === b.book && a.chapter === b.chapter;
