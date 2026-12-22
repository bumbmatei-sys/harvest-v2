/** Converts eBible.org USFM files to the importer's JSON bundle (docs/decisions/bible-translations.md). Text only: notes, Strong's numbers and layout are left out. */
import { BIBLE_BOOKS } from "../../src/lib/bible/books";

type Verse = { number: number; text: string; headings?: string[]; italics?: { start: number; end: number }[] };
type Book = { code: string; name: string; chapters: { number: number; verses: Verse[] }[] };

const identification = /^\\(id|h|toc\d|mt\d)\b/;
/** Character styles whose text stays and whose marker goes; `add` (supplied words) is kept as italics. */
const styles = new Set(["w", "nd", "wj", "tl", "add"]);

function inline(raw: string) {
  const text = raw.replace(/\\f .*?\\f\*/g, "").replace(/\|strong="[^"]*"/g, "").replace(/¶/g, "");
  let out = "", added = 0;
  const italics: { start: number; end: number }[] = [];
  let open: number | null = null;
  for (const part of text.split(/(\\\+?[a-z]+\d*\*?[ ]?)/)) {
    const marker = /^\\\+?([a-z]+\d*)(\*)?( )?$/.exec(part);
    if (!marker) {
      for (const char of part) if (!/\s/.test(char)) out += char; else if (out && !out.endsWith(" ")) out += " ";
      continue;
    }
    const [, name, closing, space] = marker;
    if (!styles.has(name)) throw new Error(`Unknown USFM marker \\${name}`);
    // The space after an opening marker belongs to the marker; the space after a closing one belongs to the text.
    if (name === "add") {
      if (!closing) { if (!added++) open = out.length; }
      else if (!--added && open !== null) { italics.push({ start: open, end: out.trimEnd().length }); open = null; }
    }
    if (closing && space && out && !out.endsWith(" ")) out += " ";
  }
  const trimmed = out.trimEnd();
  return { text: trimmed, italics: italics.filter(({ start, end }) => end > start) };
}

export function usfmToBundle(files: readonly string[]) {
  const books = new Map<string, Book>();
  for (const file of files) {
    let book: Book | null = null, verses: Verse[] | null = null, headings: string[] = [];
    for (const line of file.replace(/^\uFEFF/, "").split("\n").map((item) => item.trim()).filter(Boolean)) {
      const id = /^\\id (\S+)/.exec(line);
      if (id) {
        const meta = BIBLE_BOOKS.find((item) => item.code === id[1]);
        if (!meta) break;
        book = { code: meta.code, name: meta.name, chapters: [] };
        books.set(meta.code, book);
      } else if (identification.test(line) || line === "\\b") {
        continue;
      } else if (/^\\c \d+$/.test(line)) {
        verses = [];
        book!.chapters.push({ number: Number(line.slice(3)), verses });
        // A heading left over after the last verse is a closing note on the letter, not part of a verse.
        headings = [];
      } else {
        const heading = /^\\(?:d|s1) (.*)$/.exec(line), verse = /^\\v (\d+) (.*)$/.exec(line);
        if (heading) headings.push(inline(heading[1]).text);
        else if (verse) {
          const { text, italics } = inline(verse[2]);
          verses!.push({ number: Number(verse[1]), text, ...(headings.length ? { headings } : {}), ...(italics.length ? { italics } : {}) });
          headings = [];
        } else if (!/^\\(p|q1)$/.test(line)) throw new Error(`Unknown USFM line in ${book?.code}: ${line.slice(0, 40)}`);
      }
    }
  }
  return { books: BIBLE_BOOKS.flatMap((meta) => books.get(meta.code) ?? []) };
}
