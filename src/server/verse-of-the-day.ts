import type { Database } from "../db/client";
import { DEFAULT_VERSION, readerHref } from "../lib/bible/reference";
import { VERSE_OF_THE_DAY_REFS, type VerseOfTheDay } from "../lib/bible/verse-of-the-day";
import { readBibleRange } from "./bible-text";

/**
 * The Home's "For your day": one verse per UTC day, picked by the day number (no randomness, so everyone sees the same verse and a reload never
 * changes it), read from the same published text as the reader. Null while no text is imported, so the Home leaves the card out.
 */
export async function verseOfTheDay(db: Database, now: number): Promise<VerseOfTheDay | null> {
  const { book, chapter, verse } = VERSE_OF_THE_DAY_REFS[Math.floor(now / 86_400_000) % VERSE_OF_THE_DAY_REFS.length];
  const at: [string, number, number] = [book, chapter, verse];
  try {
    const [found] = (await readBibleRange(db, { version: DEFAULT_VERSION, start: at, end: at })).verses;
    return { version: DEFAULT_VERSION, ref: { book, chapter }, verse, text: found.text, href: readerHref(DEFAULT_VERSION, { book, chapter }, verse) };
  } catch { return null; }
}
