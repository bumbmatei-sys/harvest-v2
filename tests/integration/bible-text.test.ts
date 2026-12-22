import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import * as schema from "../../src/db/schema";
import { importBible } from "../../scripts/import-bible";
import { GET as versions } from "../../src/app/api/bible/versions/route";
import { GET as books } from "../../src/app/api/bible/books/route";
import { GET as chapter } from "../../src/app/api/bible/chapter/route";
import { GET as range } from "../../src/app/api/bible/verses/route";
import { GET as search } from "../../src/app/api/bible/search/route";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async (original) => ({ ...await original<object>(), getDb: () => fixture.db }));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let source: Buffer;
const metadata = (code: string, languageCode = "en") => ({
  code,
  name: `Synthetic ${code}`,
  language: { code: languageCode, name: languageCode === "en" ? "English" : "French" },
  licenseName: "Synthetic fixture",
  licenseUrl: "https://example.invalid/license",
  attributionText: "Invented for Harvest tests",
  sourceUrl: "https://example.invalid/source",
  sourceEdition: "Test edition",
  sourceSha256: createHash("sha256").update(source).digest("hex"),
  licenseReview: { reference: "Synthetic fixture review", globalPublicationApproved: true },
});

const request = (path: string) => new Request(`https://harvest.example.invalid/api/bible/${path}`);

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  source = await readFile(new URL("../fixtures/bible/synthetic.json", import.meta.url));
  await fixture.admin.query(`SET ROLE ${fixture.migrationOwner}`);
  const importer = drizzle(fixture.admin, { schema });
  await importBible(importer, metadata("MOCK"), source);
  await importBible(importer, metadata("MOCK"), source, true);
  await importBible(importer, metadata("OTHER"), source, true);
  await importBible(importer, metadata("DRAFT", "fr"), source);
}, 120_000);
afterAll(async () => { await fixture?.close(); });

it("returns public versions and books without a session and keeps drafts private", async () => {
  const versionsResponse = await versions(request("versions"));
  expect(versionsResponse.status).toBe(200);
  expect(await versionsResponse.json()).toMatchObject({ languages: [{ code: "en", name: "English", versions: [
    { code: "MOCK", attributionText: "Invented for Harvest tests", status: "published" }, { code: "OTHER" },
  ] }] });
  const result = await books(request("books?version=mock"));
  expect(await result.json()).toEqual({ version: "MOCK", books: [
    { code: "TST", name: "Sample Book", chapters: [1, 2] },
    { code: "TS2", name: "Second Sample", chapters: [1] },
  ] });
  expect((await books(request("books?version=DRAFT"))).status).toBe(404);
  expect((await chapter(request("chapter?version=DRAFT&book=TST&chapter=1"))).status).toBe(404);
  expect((await search(request("search?version=DRAFT&q=run"))).status).toBe(404);
});

it("returns chapter text, formatting and navigation across book boundaries", async () => {
  const first = await chapter(request("chapter?version=MOCK&book=TST&chapter=1"));
  expect(await first.json()).toMatchObject({
    next: { book: "TST", chapter: 2 },
    previous: null,
    verses: [
      { verse: 1, headings: ["Synthetic heading"], italics: [{ start: 4, end: 11 }] },
      { verse: 3, headings: [], italics: [] },
    ],
  });
  const last = await chapter(request("chapter?version=MOCK&book=TS2&chapter=1"));
  expect(await last.json()).toMatchObject({ previous: { book: "TST", chapter: 2 }, next: null });
});

it("reads inclusive ranges across books and refuses reversed and missing references", async () => {
  const result = await range(request("verses?version=MOCK&start=TST.1.3&end=TS2.1.1"));
  expect((await result.json()).verses.map(({ book, chapter, verse }: { book: string; chapter: number; verse: number }) =>
    `${book}.${chapter}.${verse}`)).toEqual(["TST.1.3", "TST.2.1", "TS2.1.1"]);
  expect((await range(request("verses?version=MOCK&start=TST.1.3&end=TST.1.1"))).status).toBe(400);
  expect((await range(request("verses?version=MOCK&start=TST.1.2&end=TST.1.3"))).status).toBe(404);
});

it("stems words, limits results to the selected translation and paginates without repeating verses", async () => {
  const first = await search(request("search?version=MOCK&q=runs&limit=1"));
  const page = await first.json();
  expect(page).toEqual({
    version: "MOCK",
    total: 2,
    items: [{ book: "TST", chapter: 1, verse: 1, snippet: expect.stringContaining("running beside the silver fence"), marks: expect.any(Array) }],
    next: "1.1.1",
  });
  expect(page.items[0].snippet).not.toMatch(/[\uE000\uE001]/);
  expect(page.total).toBe(2);
  const [[start, end]] = page.items[0].marks;
  expect(page.items[0].snippet.slice(start, end)).toMatch(/^run/i);
  const second = await search(request("search?version=MOCK&q=runs&limit=1&after=1.1.1"));
  expect(await second.json()).toMatchObject({ items: [{ book: "TST", chapter: 1, verse: 3 }], next: null });
  expect((await search(request("search?version=MOCK&q=run&limit=51"))).status).toBe(400);
});

it("forces RLS for every Bible table and grants the app read-only access", async () => {
  const { rows } = await fixture.pool.query(`
    select relrowsecurity, relforcerowsecurity, has_table_privilege(oid, 'INSERT') as insert,
      has_table_privilege(oid, 'UPDATE') as update, has_table_privilege(oid, 'DELETE') as delete
    from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'bible_%'
  `);
  expect(rows).toHaveLength(5);
  for (const row of rows) expect(row).toEqual({ relrowsecurity: true, relforcerowsecurity: true, insert: false, update: false, delete: false });
  for (const table of ["bible_books", "bible_chapters", "bible_verses"]) {
    expect((await fixture.pool.query(`select * from ${table} where version_code = 'DRAFT'`)).rowCount).toBe(0);
  }
  expect((await fixture.pool.query("select * from bible_languages where code = 'fr'")).rowCount).toBe(0);
  expect((await fixture.admin.query("select * from bible_verses")).rowCount).toBe(0);
  const app = await fixture.pool.connect();
  try {
    await app.query("begin");
    await app.query("select set_config('app.bible_import_version', 'DRAFT', true)");
    expect((await app.query("select * from bible_verses where version_code = 'DRAFT'")).rowCount).toBe(0);
  } finally {
    await app.query("rollback");
    app.release();
  }
});

it("checks local integrity and publication approval before importing and retries without duplicating verses", async () => {
  const importer = drizzle(fixture.admin, { schema });
  await expect(importBible(importer, metadata("MOCK"), source, true)).resolves.toEqual({ code: "MOCK", status: "published" });
  await expect(importBible(importer, metadata("BAD"), Buffer.from("modified"), true)).rejects.toThrow("digest");
  await expect(importBible(importer, {
    ...metadata("BAD"), licenseReview: { reference: "Synthetic draft review", globalPublicationApproved: false },
  }, source, true)).rejects.toThrow("licence review");
  expect((await fixture.pool.query("select count(*)::int from bible_verses where version_code = 'MOCK'")).rows[0].count).toBe(4);
});

it("publishes a preview edition only with its own recorded approval, and never in production", async () => {
  const importer = drizzle(fixture.admin, { schema });
  const pending = (previewPublicationApproved?: boolean) => ({ ...metadata("PREVIEW"), licenseReview: { reference: "Synthetic preview review", globalPublicationApproved: false, previewPublicationApproved } });
  await expect(importBible(importer, pending(), source, "preview")).rejects.toThrow("licence review");
  await expect(importBible(importer, pending(true), source, true)).rejects.toThrow("licence review");
  vi.stubEnv("HARVEST_ENV", "");
  await expect(importBible(importer, pending(true), source, "preview")).rejects.toThrow("HARVEST_ENV");
  vi.stubEnv("HARVEST_ENV", "production");
  await expect(importBible(importer, pending(true), source, "preview")).rejects.toThrow("HARVEST_ENV");
  vi.stubEnv("HARVEST_ENV", "staging");
  vi.stubEnv("VERCEL_ENV", "production");
  await expect(importBible(importer, pending(true), source, "preview")).rejects.toThrow("production");
  vi.unstubAllEnvs();
  expect((await books(request("books?version=PREVIEW"))).status).toBe(404);
  vi.stubEnv("HARVEST_ENV", "test");
  await expect(importBible(importer, pending(true), source, "preview")).resolves.toEqual({ code: "PREVIEW", status: "published" });
  expect((await books(request("books?version=PREVIEW"))).status).toBe(200);
  vi.unstubAllEnvs();
});

it("reads a gzipped file against the digest of its text", async () => {
  const { readBibleSource } = await import("../../scripts/import-bible");
  expect((await readBibleSource("data/bible/kjv.json.gz")).subarray(0, 10).toString()).toBe('{"books":[');
});
