import { describe, expect, it } from "vitest";
import { BibleUnavailableError, createServerBibleClient } from "../../src/lib/bible/server-client";
import { syntheticBibleFetch } from "../fixtures/bible/fetch";

const client = (fetcher = syntheticBibleFetch()) => createServerBibleClient({ fetcher, storage: null });

describe("server Bible client", () => {
  it("lists the published versions under their language", async () => {
    const api = client();
    expect(api.source).toBe("server");
    expect(await api.listVersions()).toEqual([{ code: "en", name: "English", localName: "English", versions: [
      { code: "KJV", name: "Synthetic version", language: "en", licence: { name: "Synthetic licence", url: "https://example.invalid/licence" }, attribution: "Invented for tests" }] }]);
  });

  it("lists the books with their testament and chapter count", async () => {
    expect(await client().listBooks("KJV")).toEqual([{ code: "PSA", name: "Psalms", testament: "old", chapters: 150 }, { code: "JHN", name: "John", testament: "new", chapters: 21 }]);
    expect(await client().listBooks("WEB")).toEqual([]);
  });

  it("reads a chapter with supplied words marked and headings above their verse", async () => {
    const chapter = await client().getChapter("KJV", { book: "JHN", chapter: 1 });
    expect(chapter).toMatchObject({ version: "KJV", book: { code: "JHN", testament: "new" }, previous: { book: "PSA", chapter: 150 }, next: null });
    expect(chapter!.verses).toEqual([
      { number: 1, heading: "A synthetic heading", segments: [{ text: "Alpha " }, { text: "is", added: true }, { text: " the first." }] },
      { number: 2, segments: [{ text: "Beta follows alpha." }] },
    ]);
    expect(await client().getChapter("KJV", { book: "JHN", chapter: 2 })).toBeNull();
  });

  it("reads a verse range, and nothing for a verse that is not there", async () => {
    expect((await client().getVerses("KJV", { book: "JHN", chapter: 1, verse: 1, endVerse: 2 })).map((verse) => verse.number)).toEqual([1, 2]);
    expect(await client().getVerses("KJV", { book: "JHN", chapter: 1, verse: 9 })).toEqual([]);
  });

  it("searches with marks, a total and a cursor", async () => {
    const first = await client().search("KJV", "alpha", { limit: 1 });
    expect(first).toEqual({ total: 2, nextCursor: "2.1.1", hits: [{ reference: { book: "JHN", chapter: 1, verse: 1 }, snippet: { text: "Alpha is the first.", marks: [[0, 5]] } }] });
    const rest = await client().search("KJV", "alpha", { cursor: first.nextCursor, limit: 1 });
    expect(rest.hits.map((hit) => hit.reference.verse)).toEqual([2]);
    expect(await client().search("KJV", "  ")).toEqual({ hits: [], total: 0, nextCursor: null });
  });

  it("says the Bible is unavailable when the network or the server fails, and asks again next time", async () => {
    for (const broken of [async () => { throw new TypeError("offline"); }, async () => new Response(null, { status: 429 }), async () => new Response("x", { status: 500 })]) {
      await expect(client(broken as typeof fetch).getChapter("KJV", { book: "JHN", chapter: 1 })).rejects.toBeInstanceOf(BibleUnavailableError);
      await expect(client(broken as typeof fetch).search("KJV", "alpha")).rejects.toBeInstanceOf(BibleUnavailableError);
    }
    let online = false;
    const fetcher = syntheticBibleFetch();
    const api = client((async (input: RequestInfo | URL) => { if (!online) throw new TypeError("offline"); return fetcher(input); }) as typeof fetch);
    await expect(api.listVersions()).rejects.toBeInstanceOf(BibleUnavailableError);
    online = true;
    expect(await api.listVersions()).toHaveLength(1);
  });
});
