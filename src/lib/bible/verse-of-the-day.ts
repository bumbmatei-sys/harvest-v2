import { KJV_SAMPLE } from "./fixture/kjv-sample";
import { DEFAULT_VERSION, parseChapterKey, readerHref } from "./reference";
import type { ChapterRef } from "./types";

export type VerseOfTheDay = { version: string; ref: ChapterRef; verse: number; text: string; href: string };

const DAY = 86_400_000;
/** Every verse the reader holds today, in reading order: the one list the verse of the day is picked from (the same content and version `/bible` reads). */
const verses = Object.entries(KJV_SAMPLE).flatMap(([key, list]) => {
  const ref = parseChapterKey(key);
  return ref ? list.map((verse) => ({ ref, verse: verse.number, text: verse.segments.map((segment) => segment.text).join("") })) : [];
});

/**
 * The Home's "For your day": one verse per UTC day, picked by the day number from the Bible content the reader already uses (no new source, no
 * randomness, so everyone sees the same verse on the same day and a reload never changes it). The link opens that verse in the reader.
 */
export function verseOfTheDay(now: number): VerseOfTheDay | null {
  if (!verses.length) return null;
  const pick = verses[Math.floor(now / DAY) % verses.length];
  return { version: DEFAULT_VERSION, ref: pick.ref, verse: pick.verse, text: pick.text, href: readerHref(DEFAULT_VERSION, pick.ref, pick.verse) };
}
