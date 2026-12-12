/**
 * The Bible screens' client contract (free personal app, founder decisions 12 Dec 2026). The screens only talk to a `BibleClient`; today it is the
 * fixture in ./fixture-client.ts (a tiny public-domain KJV sample and personal data kept on this device), and when the server work lands only the
 * adapter changes (./client.ts). Text is public; personal data (bookmarks, highlights, reflections, reading settings, last position) is private to
 * the signed-in person.
 */

/** A chapter in a book (USFM code such as `JHN`). */
export type ChapterRef = { book: string; chapter: number };
/** One verse, or a range in one chapter (`endVerse` >= `verse`). */
export type VerseRange = ChapterRef & { verse: number; endVerse?: number };

export type BibleLanguage = { code: string; /** The language's own name (English, Română). */ name: string; /** Its name in the reader's language. */ localName: string };
export type BibleVersion = {
  /** Short name shown on the translation pill (BSB, WEB, KJV). */ code: string;
  name: string; language: string;
  licence: { name: string; url: string | null };
  attribution: string;
};
export type BibleLanguageGroup = BibleLanguage & { versions: readonly BibleVersion[] };

export type BibleBook = { code: string; name: string; testament: "old" | "new"; chapters: number };

/** A piece of verse text; `added` marks words a translation supplied (printed in italics, KJV style). */
export type VerseSegment = { text: string; added?: boolean };
export type BibleVerse = {
  number: number;
  segments: readonly VerseSegment[];
  /** A section heading printed before this verse. */ heading?: string;
  /** This verse starts a new paragraph. */ paragraph?: boolean;
};
export type BibleChapter = {
  version: string; book: BibleBook; chapter: number;
  verses: readonly BibleVerse[];
  previous: ChapterRef | null; next: ChapterRef | null;
};

/** A snippet with the matched words marked as [start, end) character ranges. */
export type BibleSnippet = { text: string; marks: readonly (readonly [number, number])[] };
export type BibleSearchHit = { reference: VerseRange; snippet: BibleSnippet };
export type BibleSearchPage = { hits: readonly BibleSearchHit[]; total: number; nextCursor: string | null };

/** The fixed highlight palette (theme section accents). */
export const HIGHLIGHT_COLORS = ["sage", "sand", "blue", "violet", "rose"] as const;
export type HighlightColor = typeof HIGHLIGHT_COLORS[number];

type Saved = { id: string; version: string; range: VerseRange; createdAt: string };
export type BibleBookmark = Saved & { kind: "bookmark" };
export type BibleHighlight = Saved & { kind: "highlight"; color: HighlightColor };
export type BibleReflection = Saved & { kind: "reflection"; text: string; updatedAt: string };
export type BibleSavedItem = BibleBookmark | BibleHighlight | BibleReflection;
export type BibleSavedKind = BibleSavedItem["kind"];

export const READING_FONTS = ["serif", "literata", "sans"] as const;
export type ReadingFont = typeof READING_FONTS[number];
export const LINE_SPACINGS = ["compact", "comfortable", "roomy"] as const;
export type LineSpacing = typeof LINE_SPACINGS[number];
/** `app` follows the app's own light or dark colours; the others are the reading themes. */
export const READING_THEME_IDS = ["app", "white", "cream", "grey", "sepia", "dark", "navy", "black"] as const;
export type ReadingThemeId = typeof READING_THEME_IDS[number];
export type ReadingSettings = {
  version: string; fontSize: number; lineSpacing: LineSpacing; font: ReadingFont; theme: ReadingThemeId; continuousScroll: boolean;
};
export type LastPosition = ChapterRef & { version: string; verse?: number };

export type SavedFilter = { kinds?: readonly BibleSavedKind[]; query?: string };

export interface BibleClient {
  /** Where the data comes from: `fixture` until the server routes exist. */
  readonly source: "fixture" | "server";
  listVersions(): Promise<readonly BibleLanguageGroup[]>;
  listBooks(version: string): Promise<readonly BibleBook[]>;
  /** null when the version does not hold that chapter. */
  getChapter(version: string, ref: ChapterRef): Promise<BibleChapter | null>;
  getVerses(version: string, range: VerseRange): Promise<readonly BibleVerse[]>;
  search(version: string, query: string, options?: { cursor?: string | null; limit?: number }): Promise<BibleSearchPage>;
  personal: {
    listSaved(filter?: SavedFilter): Promise<readonly BibleSavedItem[]>;
    /** Everything saved on one chapter, to mark the verses while reading. */
    listForChapter(version: string, ref: ChapterRef): Promise<readonly BibleSavedItem[]>;
    addBookmark(version: string, range: VerseRange): Promise<BibleBookmark>;
    setHighlight(version: string, range: VerseRange, color: HighlightColor): Promise<BibleHighlight>;
    saveReflection(version: string, range: VerseRange, text: string, id?: string): Promise<BibleReflection>;
    remove(id: string): Promise<void>;
    getSettings(): Promise<ReadingSettings>;
    saveSettings(settings: Partial<ReadingSettings>): Promise<ReadingSettings>;
    getLastPosition(): Promise<LastPosition | null>;
    saveLastPosition(position: LastPosition): Promise<void>;
  };
}
