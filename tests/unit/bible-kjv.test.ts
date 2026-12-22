import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { usfmToBundle } from "../../scripts/bible/usfm";
import { BIBLE_BOOKS } from "../../src/lib/bible/books";

type Verse = { number: number; text: string; headings?: string[]; italics?: { start: number; end: number }[] };
type Bundle = { books: { code: string; name: string; chapters: { number: number; verses: Verse[] }[] }[] };

describe("USFM conversion", () => {
  const word = (text: string) => `\\w ${text}|strong="G0001"\\w*`;
  const source = ["\\id MAT synthetic", "\\c 1", "\\s1 \\tl ALEPH.\\tl*", "\\d A synthetic title of \\nd LORD\\nd*", "\\p",
    `\\v 1 ¶ ${word("Alpha")} \\add is\\add* ${word("beta")}.\\f + \\fr 1.1 \\ft note: not text\\f*`, "\\q1",
    `\\v 2 \\wj \\+w Gamma|strong="G1"\\+w* \\+add delta\\+add*\\wj*`, "\\s1 Written from a synthetic place."].join("\n");

  it("keeps the words, marks added words, and leaves notes, numbers and markup out", () => {
    expect(usfmToBundle([source])).toEqual({ books: [{ code: "MAT", name: "Matthew", chapters: [{ number: 1, verses: [
      { number: 1, text: "Alpha is beta.", headings: ["ALEPH.", "A synthetic title of LORD"], italics: [{ start: 6, end: 8 }] },
      { number: 2, text: "Gamma delta", italics: [{ start: 6, end: 11 }] },
    ] }] }] });
  });

  it("leaves out books outside the 66 and refuses a marker it does not know", () => {
    expect(usfmToBundle([source, "\\id TOB synthetic\n\\c 1\n\\v 1 x"]).books.map((book) => book.code)).toEqual(["MAT"]);
    expect(() => usfmToBundle(["\\id MAT x\n\\c 1\n\\v 1 a \\zz b"])).toThrow("zz");
  });
});

describe("the committed King James Version", () => {
  const packed = readFileSync("data/bible/kjv.json.gz"), plain = gunzipSync(packed);
  const manifest = JSON.parse(readFileSync("data/bible/kjv.manifest.json", "utf8"));
  const { books } = JSON.parse(plain.toString("utf8")) as Bundle;
  const verse = (code: string, chapter: number, number: number) =>
    books.find((book) => book.code === code)!.chapters.find((item) => item.number === chapter)!.verses.find((item) => item.number === number)!;

  it("holds the 66 books in order with every chapter and verse", () => {
    expect(books.map((book) => book.code)).toEqual(BIBLE_BOOKS.map((book) => book.code));
    expect(books.map((book) => book.chapters.length)).toEqual(BIBLE_BOOKS.map((book) => book.chapters));
    expect(books.flatMap((book) => book.chapters).length).toBe(1189);
    expect(books.flatMap((book) => book.chapters.flatMap((chapter) => chapter.verses)).length).toBe(31102);
  });

  it("reads as the King James text", () => {
    expect(verse("GEN", 1, 1).text).toBe("In the beginning God created the heaven and the earth.");
    expect(verse("JHN", 3, 16).text).toBe("For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.");
    expect(verse("MAT", 5, 14).text).toBe("Ye are the light of the world. A city that is set on an hill cannot be hid.");
    expect(verse("REV", 22, 21).text).toBe("The grace of our Lord Jesus Christ be with you all. Amen.");
    const added = verse("JHN", 1, 8);
    expect(added.italics!.map(({ start, end }) => added.text.slice(start, end))).toEqual(["was sent"]);
    expect(verse("PSA", 3, 1).headings).toEqual(["A Psalm of David, when he fled from Absalom his son."]);
    expect(verse("PSA", 119, 1).headings).toEqual(["א ALEPH."]);
    expect(plain.toString("utf8")).not.toMatch(/strong=|\\\\[a-z]|¶|\|/);
  });

  it("matches its manifest, which keeps global publication pending", () => {
    expect(createHash("sha256").update(plain).digest("hex")).toBe(manifest.sourceSha256);
    expect(manifest.licenseReview).toMatchObject({ globalPublicationApproved: false, previewPublicationApproved: true });
    expect(manifest.sourceUrl).toBe("https://ebible.org/Scriptures/eng-kjv2006_usfm.zip");
  });
});
