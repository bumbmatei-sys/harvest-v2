import { describe, expect, it } from "vitest";
import { BIBLE_BOOKS } from "../../src/lib/bible/books";
import { createServerBibleClient } from "../../src/lib/bible/server-client";
import type { DeviceStorage } from "../../src/lib/bible/device-store";
import { createDevicePersonal } from "../../src/lib/bible/device-personal";
import type { BibleClient, BibleVerse } from "../../src/lib/bible/types";
import { syntheticBibleFetch } from "../fixtures/bible/fetch";
import { deleteBibleDeviceData, forgetBibleDataAfterSignIn } from "../../src/lib/bible/device-store";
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

const device = (storage: DeviceStorage | null, now?: () => Date, owner: string | null = null): BibleClient => {
  const api = createServerBibleClient({ fetcher: syntheticBibleFetch(), storage, ...(now ? { now } : {}), owner });
  const getVerses = api.getVerses;
  return { ...api, personal: createDevicePersonal({ storage, now: now ?? (() => new Date()), owner, getVerses }).personal };
};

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
    expect(formatReference({ book: "PSA", chapter: 23, verse: 4 })).toBe("Psalm 23:4");
    expect(formatReference({ book: "PSA", chapter: 117 })).toBe("Psalm 117");
    expect(findBook("Psalms")?.name).toBe("Psalms");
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

describe("personal data kept on the device", () => {
  it("keeps personal data on the device: bookmarks, one highlight per verse, reflections, settings and position", async () => {
    const storage = memoryStorage();
    let tick = 0;
    const client = device(storage, () => new Date(Date.UTC(2026, 11, 12, 10, 0, tick++)));
    const range = { book: "JHN", chapter: 1, verse: 1 };
    const bookmark = await client.personal.addBookmark("KJV", range);
    expect((await client.personal.addBookmark("KJV", range)).id).toBe(bookmark.id);
    await client.personal.setHighlight("KJV", range, "sage");
    await client.personal.setHighlight("KJV", range, "rose");
    const reflection = await client.personal.saveReflection("KJV", { book: "PSA", chapter: 23, verse: 4 }, "Not alone in the valley");
    await client.personal.saveReflection("KJV", reflection.range, "Never alone in the valley", reflection.id);
    const all = await client.personal.listSaved();
    expect(all.map((item) => item.kind)).toEqual(["reflection", "highlight", "bookmark"]);
    expect(all.filter((item) => item.kind === "highlight").map((item) => item.kind === "highlight" && item.color)).toEqual(["rose"]);
    expect((await client.personal.listSaved({ kinds: ["reflection"] }))[0]).toMatchObject({ text: "Never alone in the valley" });
    expect((await client.personal.listSaved({ query: "valley" })).map((item) => item.kind)).toEqual(["reflection"]);
    expect((await client.personal.listSaved({ query: "the first" })).map((item) => item.kind)).toEqual(["highlight", "bookmark"]);
    expect((await client.personal.listSaved({ query: "john 1:1" })).map((item) => item.kind)).toEqual(["highlight", "bookmark"]);
    expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toHaveLength(2);
    await client.personal.remove(bookmark.id);
    expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toHaveLength(1);
    expect((await client.personal.saveSettings({ theme: "sepia", fontSize: 24 })).theme).toBe("sepia");
    await client.personal.saveLastPosition({ version: "KJV", book: "PSA", chapter: 23 });
    // A new client on the same device reads it all back.
    const again = device(storage);
    expect(await again.personal.getSettings()).toMatchObject({ theme: "sepia", fontSize: 24 });
    expect(await again.personal.getLastPosition()).toEqual({ version: "KJV", book: "PSA", chapter: 23 });
    expect(await again.personal.listSaved()).toHaveLength(2);
  });
  it("works in memory when the device has no storage, and ignores broken stored data", async () => {
    const client = device(null);
    await client.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 2 });
    expect(await client.personal.listSaved()).toHaveLength(1);
    const broken = memoryStorage();
    broken.setItem("harvest-bible-fixture-v1:visitor", "{not json");
    expect(await device(broken).personal.getSettings()).toMatchObject({ version: "KJV", theme: "app" });
  });
});

describe("chapter layout", () => {
  it("starts a paragraph at each heading and paragraph mark", () => {
    const verse = (number: number, extra: Partial<BibleVerse> = {}): BibleVerse => ({ number, segments: [{ text: `Synthetic ${number}.` }], ...extra });
    const blocks = chapterBlocks([verse(1, { heading: "First" }), verse(2), verse(3, { paragraph: true }), verse(4, { heading: "Second" }), verse(5)]);
    expect(blocks.map((block) => [block.heading ?? null, block.verses[0].number, block.verses.length])).toEqual([
      ["First", 1, 2], [null, 3, 1], ["Second", 4, 2]]);
  });
});

describe("personal data on a shared device", () => {
  it("keeps each person's saved verses under their own key and never shows them to the next person", async () => {
    const storage = memoryStorage();
    storage.setItem("unrelated", "kept");
    const ana = device(storage, undefined, "user-ana");
    await ana.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    await ana.personal.saveReflection("KJV", { book: "PSA", chapter: 23, verse: 1 }, "Private");
    expect([...storage.data.keys()]).toContain("harvest-bible-fixture-v1:user:user-ana");
    // The next person on this device: Ana's key is deleted on load and nothing of hers is listed.
    const ben = device(storage, undefined, "user-ben");
    expect(await ben.personal.listSaved()).toEqual([]);
    expect([...storage.data.keys()].filter((key) => key.includes("user-ana"))).toEqual([]);
    // A visitor does not see Ben's data either, and Ben's key goes.
    await ben.personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 2 });
    expect(await device(storage, undefined, null).personal.listSaved()).toEqual([]);
    expect([...storage.data.keys()].filter((key) => key.includes("user-ben"))).toEqual([]);
    expect(storage.getItem("unrelated")).toBe("kept");
  });
  it("deletes other people's data after sign-in and everything at sign-out", async () => {
    const storage = memoryStorage();
    storage.setItem("unrelated", "kept");
    await device(storage, undefined, "user-ana").personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    storage.setItem("harvest-bible-fixture-v1:visitor", "{}");
    forgetBibleDataAfterSignIn({ user: { id: "user-ana" } }, storage);
    expect([...storage.data.keys()].sort()).toEqual(["harvest-bible-fixture-v1:user:user-ana", "unrelated"]);
    forgetBibleDataAfterSignIn({ user: { id: "user-ben" } }, storage);
    expect([...storage.data.keys()]).toEqual(["unrelated"]);
    await device(storage, undefined, "user-ben").personal.addBookmark("KJV", { book: "JHN", chapter: 1, verse: 1 });
    forgetBibleDataAfterSignIn(null, storage);
    expect(storage.data.size).toBe(2);
    deleteBibleDeviceData(storage);
    expect([...storage.data.keys()]).toEqual(["unrelated"]);
    expect(() => deleteBibleDeviceData(null)).not.toThrow();
  });
});
