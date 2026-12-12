/**
 * The 66 books of the Protestant canon: USFM code, English name and chapter count. Canonical order, so the next and previous chapter
 * can be worked out without a server call. Book names are English for now; a later language reads its names from the server.
 */
export type BibleBookMeta = { code: string; name: string; testament: "old" | "new"; chapters: number; aliases?: readonly string[] };

const old: readonly [string, string, number, (readonly string[])?][] = [
  ["GEN", "Genesis", 50, ["gen", "ge", "gn"]], ["EXO", "Exodus", 40, ["exod", "ex"]], ["LEV", "Leviticus", 27, ["lev", "lv"]], ["NUM", "Numbers", 36, ["num", "nm"]],
  ["DEU", "Deuteronomy", 34, ["deut", "dt"]], ["JOS", "Joshua", 24, ["josh", "jos"]], ["JDG", "Judges", 21, ["judg", "jdg"]], ["RUT", "Ruth", 4, ["ru"]],
  ["1SA", "1 Samuel", 31, ["1 sam", "1sam", "1 sa"]], ["2SA", "2 Samuel", 24, ["2 sam", "2sam", "2 sa"]], ["1KI", "1 Kings", 22, ["1 kgs", "1kgs", "1 ki"]],
  ["2KI", "2 Kings", 25, ["2 kgs", "2kgs", "2 ki"]], ["1CH", "1 Chronicles", 29, ["1 chr", "1chr", "1 ch"]], ["2CH", "2 Chronicles", 36, ["2 chr", "2chr", "2 ch"]],
  ["EZR", "Ezra", 10, ["ezr"]], ["NEH", "Nehemiah", 13, ["neh"]], ["EST", "Esther", 10, ["esth", "est"]], ["JOB", "Job", 42, ["jb"]],
  ["PSA", "Psalms", 150, ["psalm", "ps", "psa", "pss"]], ["PRO", "Proverbs", 31, ["prov", "pr", "prv"]], ["ECC", "Ecclesiastes", 12, ["eccl", "ecc", "qoh"]],
  ["SNG", "Song of Songs", 8, ["song of solomon", "song", "sos", "sg"]], ["ISA", "Isaiah", 66, ["isa", "is"]], ["JER", "Jeremiah", 52, ["jer", "jr"]],
  ["LAM", "Lamentations", 5, ["lam", "la"]], ["EZK", "Ezekiel", 48, ["ezek", "eze", "ezk"]], ["DAN", "Daniel", 12, ["dan", "dn"]], ["HOS", "Hosea", 14, ["hos"]],
  ["JOL", "Joel", 3, ["jl"]], ["AMO", "Amos", 9, ["am"]], ["OBA", "Obadiah", 1, ["obad", "ob"]], ["JON", "Jonah", 4, ["jon", "jnh"]], ["MIC", "Micah", 7, ["mic"]],
  ["NAM", "Nahum", 3, ["nah", "na"]], ["HAB", "Habakkuk", 3, ["hab"]], ["ZEP", "Zephaniah", 3, ["zeph", "zep"]], ["HAG", "Haggai", 2, ["hag"]],
  ["ZEC", "Zechariah", 14, ["zech", "zec"]], ["MAL", "Malachi", 4, ["mal"]],
];
const newer: readonly [string, string, number, (readonly string[])?][] = [
  ["MAT", "Matthew", 28, ["matt", "mt"]], ["MRK", "Mark", 16, ["mk", "mrk"]], ["LUK", "Luke", 24, ["lk", "luk"]], ["JHN", "John", 21, ["jn", "jhn", "joh"]],
  ["ACT", "Acts", 28, ["ac"]], ["ROM", "Romans", 16, ["rom", "rm"]], ["1CO", "1 Corinthians", 16, ["1 cor", "1cor", "1 co"]], ["2CO", "2 Corinthians", 13, ["2 cor", "2cor", "2 co"]],
  ["GAL", "Galatians", 6, ["gal"]], ["EPH", "Ephesians", 6, ["eph"]], ["PHP", "Philippians", 4, ["phil", "php"]], ["COL", "Colossians", 4, ["col"]],
  ["1TH", "1 Thessalonians", 5, ["1 thess", "1thess", "1 th"]], ["2TH", "2 Thessalonians", 3, ["2 thess", "2thess", "2 th"]], ["1TI", "1 Timothy", 6, ["1 tim", "1tim", "1 ti"]],
  ["2TI", "2 Timothy", 4, ["2 tim", "2tim", "2 ti"]], ["TIT", "Titus", 3, ["tit"]], ["PHM", "Philemon", 1, ["philem", "phm"]], ["HEB", "Hebrews", 13, ["heb"]],
  ["JAS", "James", 5, ["jas", "jm"]], ["1PE", "1 Peter", 5, ["1 pet", "1pet", "1 pe"]], ["2PE", "2 Peter", 3, ["2 pet", "2pet", "2 pe"]], ["1JN", "1 John", 5, ["1 jn", "1jn", "1 john"]],
  ["2JN", "2 John", 1, ["2 jn", "2jn"]], ["3JN", "3 John", 1, ["3 jn", "3jn"]], ["JUD", "Jude", 1, ["jud"]], ["REV", "Revelation", 22, ["rev", "re", "revelations"]],
];
export const BIBLE_BOOKS: readonly BibleBookMeta[] = [
  ...old.map(([code, name, chapters, aliases]) => ({ code, name, chapters, testament: "old" as const, aliases })),
  ...newer.map(([code, name, chapters, aliases]) => ({ code, name, chapters, testament: "new" as const, aliases })),
];
const byCode = new Map(BIBLE_BOOKS.map((book) => [book.code, book]));
export const bookByCode = (code: string) => byCode.get(code.toUpperCase()) ?? null;
