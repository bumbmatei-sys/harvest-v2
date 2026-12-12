import { describe, expect, it } from "vitest";
import { BIBLE_BOOKS } from "../../src/lib/bible/books";
import { createFixtureBibleClient } from "../../src/lib/bible/fixture-client";
import { deleteBibleDeviceData, forgetBibleDataAfterSignIn } from "../../src/lib/bible/device-store";
import { KJV_SAMPLE } from "../../src/lib/bible/fixture/kjv-sample";
import { adjacentChapter, chapterKey, findBook, formatReference, parseChapterKey, parseReference, rangeHas, readerHref } from "../../src/lib/bible/reference";
import { normaliseSettings, stepFontSize } from "../../src/lib/bible/settings";
import { readingThemeVars } from "../../src/lib/bible/theme";
import { READING_THEME_IDS } from "../../src/lib/bible/types";
import { chapterBlocks } from "../../src/components/bible/chapter-text";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key),
    key: (index: number) => [...data.keys()][index] ?? null, get length() { return data.size; }, data };
}

describe("Bible references", () => {
  it("knows the 66 books in canonical order with their chapter counts", () => {
    expect(BIBLE_BOOKS).toHaveLength(66);
    expect(BIBLE_BOOKS.filter((book) => book.testament === "old")).toHaveLength(39);
    expect(BIBLE_BOOKS.reduce((sum, book) => sum + book.chapters, 0)).toBe(1189);
    expect(new Set(BIBLE_BOOKS.map((book) => book.code)).size).toBe(66);
  });
  it.each([
    ["John 1", { book: "JHN", chapter: 1 }], ["john 1:5", { book: "JHN", chapter: 1, verse: 5 }], ["Jn 1:1-14", { book: "JHN", chapter: 1, verse: 1, endVerse: 14 }],
    ["1 Cor 13:4–7", { book: "1CO", chapter: 13, verse: 4, endVerse: 7 }], ["1cor 13", { book: "1CO", chapter: 13 }], ["Ps 23", { book: "PSA", chapter: 23 }],
    ["Psalm 23:1", { book: "PSA", chapter: 23, verse: 1 }], ["Song of Solomon 2", { book: "SNG", chapter: 2 }], ["Rev.", { book: "REV", chapter: 1 }],
    ["Genesis 1:1-1", { book: "GEN", chapter: 1, verse: 1 }],
  ])("reads %s", (input, expected) => expect(parseReference(input)).toEqual(expected));
  it.each(["", "Hezekiah 1", "John 22", "John 0", "John 1:5-3", "John 1:0", "1 2 3"])("rejects %j", (input) => expect(parseReference(input)).toBeNull());
  it("formats references with an en dash range", () => {
    expect(formatReference({ book: "JHN", chapter: 1 })).toBe("John 1");
    expect(formatReference({ book: "JHN", chapter: 1, verse: 1, endVerse: 14 })).toBe("John 1:1–14");
    expect(formatReference({ book: "PSA", chapter: 23, verse: 4 })).toBe("Psalms 23:4");
    expect(findBook("Jn")?.code).toBe("JHN");
  });
  it("round-trips chapter keys and builds reader links", () => {
    expect(chapterKey({ book: "1CO", chapter: 13 })).toBe("1CO.13");
    expect(parseChapterKey("1CO.13")).toEqual({ book: "1CO", chapter: 13 });
    for (const bad of ["JHN.22", "XYZ.1", "JHN", null, "jhn.1"]) expect(parseChapterKey(bad)).toBeNull();
    expect(readerHref("KJV", { book: "JHN", chapter: 1 }, 5)).toBe("/bible?v=KJV&ref=JHN.1&verse=5");
  });
  it("steps across book boundaries and stops at the ends", () => {
    expect(adjacentChapter({ book: "JHN", chapter: 1 }, -1)).toEqual({ book: "LUK", chapter: 24 });
    expect(adjacentChapter({ book: "MAL", chapter: 4 }, 1)).toEqual({ book: "MAT", chapter: 1 });
    expect(adjacentChapter({ book: "GEN", chapter: 1 }, -1)).toBeNull();
    expect(adjacentChapter({ book: "REV", chapter: 22 }, 1)).toBeNull();
    expect(rangeHas({ book: "JHN", chapter: 1, verse: 3, endVerse: 5 }, { book: "JHN", chapter: 1 }, 4)).toBe(true);
    expect(rangeHas({ book: "JHN", chapter: 1, verse: 3 }, { book: "JHN", chapter: 2 }, 3)).toBe(false);
  });
});

describe("reading settings and themes", () => {
  it("puts unknown or out-of-range values back to the defaults", () => {
    expect(normaliseSettings({ fontSize: 99, theme: "neon", font: "comic", lineSpacing: "tight", version: "<x>", continuousScroll: "yes" }))
      .toEqual({ version: "KJV", fontSize: 30, lineSpacing: "comfortable", font: "serif", theme: "app", continuousScroll: true });
    expect(stepFontSize(30, 1)).toBe(30);
    expect(stepFontSize(14, -1)).toBe(14);
    expect(stepFontSize(20, 1)).toBe(22);
  });
  it("gives every reading theme its five page colours", () => {
    for (const theme of READING_THEME_IDS) expect(Object.keys(readingThemeVars(theme))).toHaveLength(5);
    expect(readingThemeVars("app")["--reading-bg"]).toBe("var(--background)");
  });
});

describe("fixture Bible client (test and demo data only)", () => {
  it("lists BSB, WEB and KJV under English and serves only the KJV sample", async () => {
    const client = createFixtureBibleClient(memoryStorage());
    expect(client.source).toBe("fixture");
    const groups = await client.listVersions();
    expect(groups.map((group) => [group.code, group.versions.map((version) => version.code)])).toEqual([["en", ["BSB", "WEB", "KJV"]]]);
    const john = await client.getChapter("KJV", { book: "JHN", chapter: 1 });
    expect(john?.verses.map((verse) => verse.number)).toEqual(Array.from({ length: 14 }, (_, index) => index + 1));
    expect(john?.previous).toEqual({ book: "LUK", chapter: 24 });
    expect(john?.next).toEqual({ book: "JHN", chapter: 2 });
    expect(await client.getChapter("KJV", { book: "JHN", chapter: 2 })).toBeNull();
    expect(await client.getChapter("WEB", { book: "JHN", chapter: 1 })).toBeNull();
    expect((await client.getVerses("KJV", { book: "PSA", chapter: 23, verse: 1, endVerse: 2 })).map((verse) => verse.number)).toEqual([1, 2]);
    expect(Object.values(KJV_SAMPLE).flat().length).toBeLessThanOrEqual(20);
  });
  it("searches whole words in the sample with marked snippets and pages", async () => {
    const client = createFixtureBibleClient(memoryStorage());
    const page = await client.search("KJV", "light", { limit: 2 });
    expect(page.total).toBe(5);
    expect(page.hits.map((hit) => formatReference(hit.reference))).toEqual(["John 1:4", "John 1:5"]);
    const [start, end] = page.hits[0].snippet.marks[0];
    expect(page.hits[0].snippet.text.slice(start, end)).toBe("light");
    const rest = await client.search("KJV", "light", { cursor: page.nextCursor });
    expect(rest.hits).toHaveLength(3);
    expect(rest.nextCursor).toBeNull();
    expect((await client.search("KJV", "shepherd LORD")).hits.map((hit) => formatReference(hit.reference))).toEqual(["Psalms 23:1"]);
    expect((await client.search("KJV", "")).total).toBe(0);
  });
  it("keeps personal data on the device: bookmarks, one highlight per verse, reflections, settings and position", async () => {
    const storage = memoryStorage();
    let tick = 0;
    const client = createFixtureBibleClient(storage, () => new Date(Date.UTC(2026, 11, 12, 10, 0, tick++)));
    const range = { book: "JHN", chapter: 1, verse: 1 };
    const bookmark = await client.personal.addBookmark("KJV", range);
    expect((await client.personal.addBookmark("KJV", range)).id).toBe(bookmark.id);
    await client.personal.setHighlight("KJV", range, "sage");
    await client.personal.setHighlight("KJV", range, "rose");
    const reflection = await client.personal.saveReflection("KJV", { book: "PSA", chapter: 23, verse: 4 }, "Not alone");
    await client.personal.saveReflection("KJV", reflection.range, "Never alone", reflection.id);
    const all = await client.personal.listSaved();
    expect(all.map((item) => item.kind)).toEqual(["reflection", "highlight", "bookmark"]);
    expect(all.filter((item) => item.kind === "highlight").map((item) => item.kind === "highlight" && item.color)).toEqual(["rose"]);
    expect((await client.personal.listSaved({ kinds: ["reflection"] }))[0]).toMatchObject({ text: "Never alone" });
    expect((await client.personal.listSaved({ query: "valley" })).map((item) => item.kind)).toEqual(["reflection"]);
    expect((await client.personal.listSaved({ query: "john 1:1" })).map((item) => item.kind)).toEqual(["highlight", "bookmark"]);
    expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toHaveLength(2);
    await client.personal.remove(bookmark.id);
    expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toHaveLength(1);
    expect((await client.personal.saveSettings({ theme: "sepia", fontSize: 24 })).theme).toBe("sepia");
    await client.personal.saveLastPosition({ version: "KJV", book: "PSA", chapter: 23 });
    // A new client on the same device reads it all back.
    const again = createFixtureBibleClient(storage);
    expect(await again.personal.getSettings()).toMatchObject({ theme: "sepia", fontSize: 24 });
    expect(await again.personal.getLastPosition()).toEqual({ version: "KJV", book: "PSA", chapter: 23 });
    expect(await again.personal.listSaved()).toHaveLength(2);
  });
  it("works in memory when the device has no storage, and ignores broken stored data", async () => {
    const client = createFixtureBibleClient(null);
    await client.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 2 });
    expect(await client.personal.listSaved()).toHaveLength(1);
    const broken = memoryStorage();
    broken.setItem("harvest-bible-fixture-v1:visitor", "{not json");
    expect(await createFixtureBibleClient(broken).personal.getSettings()).toMatchObject({ version: "KJV", theme: "app" });
  });
});

describe("chapter layout", () => {
  it("starts a paragraph at each heading and paragraph mark", () => {
    const blocks = chapterBlocks(KJV_SAMPLE["JHN.1"]);
    expect(blocks.map((block) => [block.heading ?? null, block.verses[0].number, block.verses.length])).toEqual([
      ["The Word", 1, 5], ["The witness of John", 6, 4], [null, 10, 4], ["The Word made flesh", 14, 1]]);
    expect(KJV_SAMPLE["JHN.1"][7].segments.find((segment) => segment.added)?.text).toBe("was sent");
  });
});

describe("immersive reading", () => {
  it("hides after scrolling down past the top, shows after scrolling up or at the top, and ignores small moves", async () => {
    const { nextHidden } = await import("../../src/lib/bible/use-immersive");
    expect(nextHidden(false, 100, 140)).toBe(true);
    expect(nextHidden(true, 400, 380)).toBe(false);
    expect(nextHidden(true, 400, 405)).toBe(true);
    expect(nextHidden(false, 400, 395)).toBe(false);
    expect(nextHidden(true, 100, 30)).toBe(false);
    expect(nextHidden(false, 0, 40)).toBe(false);
  });
});

describe("fixture personal data on a shared device", () => {
  it("keeps each person's saved verses under their own key and never shows them to the next person", async () => {
    const storage = memoryStorage();
    storage.setItem("unrelated", "kept");
    const ana = createFixtureBibleClient(storage, undefined, "user-ana");
    await ana.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    await ana.personal.saveReflection("KJV", { book: "PSA", chapter: 23, verse: 1 }, "Private");
    expect([...storage.data.keys()]).toContain("harvest-bible-fixture-v1:user:user-ana");
    // The next person on this device: Ana's key is deleted on load and nothing of hers is listed.
    const ben = createFixtureBibleClient(storage, undefined, "user-ben");
    expect(await ben.personal.listSaved()).toEqual([]);
    expect([...storage.data.keys()].filter((key) => key.includes("user-ana"))).toEqual([]);
    // A visitor does not see Ben's data either, and Ben's key goes.
    await ben.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 2 });
    expect(await createFixtureBibleClient(storage, undefined, null).personal.listSaved()).toEqual([]);
    expect([...storage.data.keys()].filter((key) => key.includes("user-ben"))).toEqual([]);
    expect(storage.getItem("unrelated")).toBe("kept");
  });
  it("deletes other people's data after sign-in and everything at sign-out", async () => {
    const storage = memoryStorage();
    storage.setItem("unrelated", "kept");
    await createFixtureBibleClient(storage, undefined, "user-ana").personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    storage.setItem("harvest-bible-fixture-v1:visitor", "{}");
    forgetBibleDataAfterSignIn({ user: { id: "user-ana" } }, storage);
    expect([...storage.data.keys()].sort()).toEqual(["harvest-bible-fixture-v1:user:user-ana", "unrelated"]);
    forgetBibleDataAfterSignIn({ user: { id: "user-ben" } }, storage);
    expect([...storage.data.keys()]).toEqual(["unrelated"]);
    await createFixtureBibleClient(storage, undefined, "user-ben").personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    forgetBibleDataAfterSignIn(null, storage);
    expect(storage.data.size).toBe(2);
    deleteBibleDeviceData(storage);
    expect([...storage.data.keys()]).toEqual(["unrelated"]);
    expect(() => deleteBibleDeviceData(null)).not.toThrow();
  });
});
