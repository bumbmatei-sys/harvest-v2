import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { importBible, readBibleSource } from "../../scripts/import-bible";
import { VERSE_OF_THE_DAY_REFS } from "../../src/lib/bible/verse-of-the-day";
import { verseOfTheDay } from "../../src/server/verse-of-the-day";
import { createServerBibleClient } from "../../src/lib/bible/server-client";
import { GET as versions } from "../../src/app/api/bible/versions/route";
import { GET as books } from "../../src/app/api/bible/books/route";
import { GET as chapter } from "../../src/app/api/bible/chapter/route";
import { GET as range } from "../../src/app/api/bible/verses/route";
import { GET as search } from "../../src/app/api/bible/search/route";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async (original) => ({ ...await original<object>(), getDb: () => f.db }));
let f: Awaited<ReturnType<typeof testDatabase>>;
const routes = { versions, books, chapter, verses: range, search };
const client = () => createServerBibleClient({ storage: null, fetcher: (async (input: RequestInfo | URL) => {
  const url = new URL(String(input), "https://harvest.example.invalid");
  return routes[url.pathname.replace("/api/bible/", "") as keyof typeof routes](new Request(url));
}) as typeof fetch });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  expect(await verseOfTheDay(f.db, 0)).toBeNull();
  await f.admin.query(`SET ROLE ${f.migrationOwner}`);
  vi.stubEnv("HARVEST_ENV", "test");
  await importBible(drizzle(f.admin, { schema }), JSON.parse(await readFile("data/bible/kjv.manifest.json", "utf8")),
    await readBibleSource("data/bible/kjv.json.gz"), "preview");
  await f.admin.query("RESET ROLE");
  vi.unstubAllEnvs();
}, 240_000);
afterAll(async () => { await f?.close(); });

it("serves the committed King James Version to the reader's own client", async () => {
  const api = client();
  expect((await api.listVersions())[0].versions.map((version) => version.code)).toEqual(["KJV"]);
  const all = await api.listBooks("KJV");
  expect(all).toHaveLength(66);
  expect(all.reduce((sum, book) => sum + book.chapters, 0)).toBe(1189);
  const matthew = await api.getChapter("KJV", { book: "MAT", chapter: 5 });
  expect(matthew!.verses).toHaveLength(48);
  expect(matthew!.previous).toEqual({ book: "MAT", chapter: 4 });
  expect((await api.search("KJV", "shepherd", { limit: 2 })).total).toBeGreaterThan(30);
});

it("has a verse for every day in the list, and each day keeps the same one", async () => {
  for (const [index, ref] of VERSE_OF_THE_DAY_REFS.entries()) {
    const found = await verseOfTheDay(f.db, index * 86_400_000);
    expect(found, `${ref.book} ${ref.chapter}:${ref.verse}`).toMatchObject({ version: "KJV", ref: { book: ref.book, chapter: ref.chapter }, verse: ref.verse,
      href: `/bible?v=KJV&ref=${ref.book}.${ref.chapter}&verse=${ref.verse}` });
    expect(found!.text.length).toBeGreaterThan(10);
  }
  expect(await verseOfTheDay(f.db, 5 * 86_400_000 + 3_600_000)).toEqual(await verseOfTheDay(f.db, 5 * 86_400_000));
});

it("can be checked and removed with the documented statements", async () => {
  const blocks = [...(await readFile("docs/decisions/bible-translations.md", "utf8")).matchAll(/```sql\n([\s\S]*?)```/g)].map((match) => match[1]);
  expect(blocks).toHaveLength(2);
  const owner = await f.admin.connect();
  try {
    await owner.query(`SET ROLE ${f.migrationOwner}`);
    const run = async (block: string) => (await owner.query(block)) as unknown as { rows: Record<string, unknown>[] }[];
    const [, , check] = await run(blocks[0]);
    expect(Object.values(check.rows[0])).toEqual(["66", "1189", "31102", "published"]);
    await run(blocks[1]);
    const [, , after] = await run(blocks[0]);
    expect(Object.values(after.rows[0])).toEqual(["0", "0", "0", null]);
  } finally {
    await owner.query("RESET ROLE");
    owner.release();
  }
});
