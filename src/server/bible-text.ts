import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/request";
import { bibleBooks, bibleChapters, bibleLanguages, bibleVersions, bibleVerses } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";

export const bibleCode = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,15}$/i).transform((code) => code.toUpperCase());
const positive = z.string().regex(/^[1-9][0-9]{0,3}$/).transform(Number);
export const chapterQuery = z.object({ version: bibleCode, book: bibleCode, chapter: positive });
export const versionQuery = chapterQuery.pick({ version: true });
const address = z.tuple([bibleCode, positive, positive]);
const rangeAddress = z.string().transform((value) => value.split(".")).pipe(address);
export const rangeQuery = z.object({ version: bibleCode, start: rangeAddress, end: rangeAddress });
const searchCursor = z.string().transform((value) => value.split(".")).pipe(z.tuple([positive, positive, positive]));
export const searchQuery = z.object({
  version: bibleCode,
  q: z.string().trim().min(1).max(100),
  after: searchCursor.optional(),
  limit: positive.pipe(z.number().max(50)).optional(),
});
const notFound = () => new AccessError(404, message("Errors.bibleReferenceNotFound"), { reason: "bible_reference_not_found" });

export async function listBibleVersions(db: Database) {
  const versions = await db.select({
    languageCode: bibleLanguages.code,
    languageName: bibleLanguages.name,
    code: bibleVersions.code,
    name: bibleVersions.name,
    licenseName: bibleVersions.licenseName,
    licenseUrl: bibleVersions.licenseUrl,
    attributionText: bibleVersions.attributionText,
    status: bibleVersions.status,
  }).from(bibleVersions)
    .innerJoin(bibleLanguages, eq(bibleVersions.languageCode, bibleLanguages.code))
    .where(eq(bibleVersions.status, "published"))
    .orderBy(asc(bibleLanguages.code), asc(bibleVersions.code));
  const groups = new Map<string, { code: string; name: string; versions: Omit<(typeof versions)[number], "languageCode" | "languageName">[] }>();
  for (const { languageCode, languageName, ...version } of versions) {
    const group = groups.get(languageCode) ?? { code: languageCode, name: languageName, versions: [] };
    group.versions.push(version);
    groups.set(languageCode, group);
  }
  return { languages: [...groups.values()] };
}

async function publishedVersion(db: Database, version: string) {
  const [record] = await db.select({ language: bibleVersions.languageCode }).from(bibleVersions)
    .where(and(eq(bibleVersions.code, version), eq(bibleVersions.status, "published")));
  if (!record) throw notFound();
  return record;
}

const chapterBook = and(eq(bibleChapters.versionCode, bibleBooks.versionCode), eq(bibleChapters.bookPosition, bibleBooks.position));

export async function listBibleBooks(db: Database, { version }: z.output<typeof versionQuery>) {
  await publishedVersion(db, version);
  const books = await db.select({
    code: bibleBooks.code,
    name: bibleBooks.name,
    chapters: sql<number[]>`array_agg(${bibleChapters.number} order by ${bibleChapters.number})`,
  }).from(bibleBooks).innerJoin(bibleChapters, chapterBook)
    .where(eq(bibleBooks.versionCode, version)).groupBy(bibleBooks.position, bibleBooks.code, bibleBooks.name)
    .orderBy(asc(bibleBooks.position));
  return { version, books };
}

const verseFields = { verse: bibleVerses.number, text: bibleVerses.text, headings: bibleVerses.headings, italics: bibleVerses.italics };
const chapterPosition = sql`(${bibleChapters.bookPosition}, ${bibleChapters.number})`;
const chapterReference = { book: bibleBooks.code, chapter: bibleChapters.number };
const verseBook = and(eq(bibleVerses.versionCode, bibleBooks.versionCode), eq(bibleVerses.bookPosition, bibleBooks.position));
const versePosition = sql`(${bibleVerses.bookPosition}, ${bibleVerses.chapter}, ${bibleVerses.number})`;

export async function readBibleChapter(db: Database, { version, book, chapter }: z.output<typeof chapterQuery>) {
  const [current] = await db.select({ position: bibleBooks.position, bookName: bibleBooks.name })
    .from(bibleChapters).innerJoin(bibleBooks, chapterBook)
    .where(and(eq(bibleChapters.versionCode, version), eq(bibleBooks.code, book), eq(bibleChapters.number, chapter)));
  if (!current) throw notFound();

  const chapters = () => db.select(chapterReference).from(bibleChapters).innerJoin(bibleBooks, chapterBook);
  const position = sql`(${current.position}, ${chapter})`;
  const versionMatch = eq(bibleChapters.versionCode, version);
  const [verses, [previous], [next]] = await Promise.all([
    db.select(verseFields).from(bibleVerses).where(and(eq(bibleVerses.versionCode, version),
      eq(bibleVerses.bookPosition, current.position), eq(bibleVerses.chapter, chapter))).orderBy(asc(bibleVerses.number)),
    chapters().where(and(versionMatch, sql`${chapterPosition} < ${position}`))
      .orderBy(sql`${bibleChapters.bookPosition} desc`, sql`${bibleChapters.number} desc`).limit(1),
    chapters().where(and(versionMatch, sql`${chapterPosition} > ${position}`))
      .orderBy(asc(bibleChapters.bookPosition), asc(bibleChapters.number)).limit(1),
  ]);
  if (!verses.length) throw notFound();
  return { version, book, bookName: current.bookName, chapter, verses, previous: previous ?? null, next: next ?? null };
}

export const BIBLE_RANGE_MAX = 500;

export async function readBibleRange(db: Database, { version, start, end }: z.output<typeof rangeQuery>) {
  async function resolve([book, chapter, verse]: z.output<typeof address>) {
    const [row] = await db.select({ position: bibleVerses.bookPosition }).from(bibleVerses).innerJoin(bibleBooks, verseBook)
      .where(and(eq(bibleVerses.versionCode, version), eq(bibleBooks.code, book),
        eq(bibleVerses.chapter, chapter), eq(bibleVerses.number, verse)));
    if (!row) throw notFound();
    return [row.position, chapter, verse] as const;
  }
  const [first, last] = await Promise.all([resolve(start), resolve(end)]);
  const order = first[0] - last[0] || first[1] - last[1] || first[2] - last[2];
  if (order > 0) throw new AccessError(400, message("Errors.bibleRangeReversed"), { reason: "bible_range_reversed" });
  const verses = await db.select({ book: bibleBooks.code, chapter: bibleVerses.chapter, ...verseFields })
    .from(bibleVerses).innerJoin(bibleBooks, verseBook)
    .where(and(eq(bibleVerses.versionCode, version),
      sql`${versePosition} between (${first[0]}, ${first[1]}, ${first[2]}) and (${last[0]}, ${last[1]}, ${last[2]})`))
    .orderBy(asc(bibleVerses.bookPosition), asc(bibleVerses.chapter), asc(bibleVerses.number)).limit(BIBLE_RANGE_MAX + 1);
  if (verses.length > BIBLE_RANGE_MAX) throw new AccessError(400, message("Errors.bibleRangeTooLarge"), { reason: "bible_range_too_large", limit: BIBLE_RANGE_MAX });
  return { version, verses };
}

/** Takes the match delimiters out of a headline and keeps where each match was. */
function markedSnippet(headline: string) {
  let snippet = "", start = 0;
  const marks: [number, number][] = [];
  for (const part of headline.split(/([\uE000\uE001])/)) {
    if (part === "\uE000") start = snippet.length;
    else if (part === "\uE001") marks.push([start, snippet.length]);
    else snippet += part;
  }
  return { snippet, marks };
}

export async function searchBible(db: Database, { version, q, after, limit = 20 }: z.output<typeof searchQuery>) {
  const { language } = await publishedVersion(db, version);
  const config = language === "en" || language.startsWith("en-") ? sql`'pg_catalog.english'::regconfig` : sql`'pg_catalog.simple'::regconfig`;
  const query = sql`plainto_tsquery(${config}, ${q})`;
  const matches = and(eq(bibleVerses.versionCode, version), sql`to_tsvector(${config}, ${bibleVerses.text}) @@ ${query}`);
  const rows = await db.select({
    position: bibleVerses.bookPosition,
    book: bibleBooks.code,
    chapter: bibleVerses.chapter,
    verse: bibleVerses.number,
    snippet: sql<string>`ts_headline(${config}, ${bibleVerses.text}, ${query},
      'StartSel=\uE000, StopSel=\uE001, MaxWords=18, MinWords=8, MaxFragments=1')`,
  }).from(bibleVerses).innerJoin(bibleBooks, verseBook)
    .where(and(matches, after && sql`${versePosition} > (${after[0]}, ${after[1]}, ${after[2]})`))
    .orderBy(asc(bibleVerses.bookPosition), asc(bibleVerses.chapter), asc(bibleVerses.number)).limit(limit + 1);
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(bibleVerses).where(matches);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    version,
    total,
    items: page.map(({ book, chapter, verse, snippet }) => ({ book, chapter, verse, ...markedSnippet(snippet) })),
    next: rows.length > limit && last ? `${last.position}.${last.chapter}.${last.verse}` : null,
  };
}
