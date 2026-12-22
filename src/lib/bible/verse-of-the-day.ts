import type { ChapterRef } from "./types";

export type VerseOfTheDay = { version: string; ref: ChapterRef; verse: number; text: string; href: string };

/** The verses the Home shows, one per day. References only; the words are read from the imported text. */
export const VERSE_OF_THE_DAY_REFS: readonly (ChapterRef & { verse: number })[] = ([
  "JHN.3.16", "PSA.23.1", "MAT.5.14", "PRO.3.5", "PHP.4.13", "ISA.40.31", "JOS.1.9", "ROM.8.28", "MAT.11.28", "PSA.46.10", "1CO.13.4", "GAL.5.22",
  "EPH.2.8", "HEB.11.1", "JAS.1.5", "1PE.5.7", "PSA.119.105", "MAT.6.33", "JHN.14.6", "LAM.3.22", "MIC.6.8", "ROM.12.2", "2CO.5.17", "PSA.27.1",
  "PRO.16.3", "ISA.41.10", "JHN.15.5", "1JN.4.19", "COL.3.23", "MAT.5.9", "PSA.121.1", "REV.21.4",
]).map((key) => { const [book, chapter, verse] = key.split("."); return { book, chapter: Number(chapter), verse: Number(verse) }; });
