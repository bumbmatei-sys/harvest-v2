import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import { Client, Pool } from "pg";
import { z } from "zod";
import type { Database } from "../src/db/request";
import * as schema from "../src/db/schema";
import neon from "../docs/setup/neon-project.json";

const { bibleBooks, bibleChapters, bibleLanguages, bibleVersions, bibleVerses } = schema;

const code = z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,15}$/);
const label = z.string().trim().min(1).max(240);
const https = z.url({ protocol: /^https$/ });
const bibleManifest = z.object({
  code,
  name: label,
  language: z.object({ code: z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/), name: label }),
  licenseName: label,
  licenseUrl: https,
  attributionText: z.string().trim().min(1).max(3000),
  sourceUrl: https,
  sourceEdition: label,
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  licenseReview: z.object({
    reference: label,
    globalPublicationApproved: z.boolean(),
    /** Development, CI, preview and staging only, while global publication is still pending. */
    previewPublicationApproved: z.boolean().optional(),
  }),
});

const number = z.number().int().min(1).max(9999);
const verse = z.object({
  number,
  text: z.string().refine((value) => value.trim().length > 0 && !value.includes("\0")),
  headings: z.array(label).optional(),
  italics: z.array(z.object({ start: z.number().int().nonnegative(), end: z.number().int().positive() })).optional(),
}).refine(({ text, italics }) => (italics ?? []).every(({ start, end }, at, spans) =>
  start < end && end <= text.length && (at === 0 || spans[at - 1].end <= start)), "Invalid italic offsets");
const increasing = (items: { number: number }[]) => items.every((item, index) => !index || item.number > items[index - 1].number);
const chapter = z.object({ number, verses: z.array(verse).min(1).refine(increasing, "Verses must be in order") });
const book = z.object({ code, name: label, chapters: z.array(chapter).min(1).refine(increasing, "Chapters must be in order") });
const bundle = z.object({
  books: z.array(book).min(1).max(9999)
    .refine((books) => new Set(books.map(({ code }) => code)).size === books.length, "Duplicate book code"),
});

/** The normalized text of a local edition file, unpacked when it is gzipped. The manifest's digest is of this text. */
export async function readBibleSource(path: string) {
  const bytes = await readFile(path);
  return path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
}

const PREVIEW_HOSTS = { test: undefined, local: neon.devEndpointHost, preview: neon.previewEndpointHost, staging: neon.stagingEndpointHost };
type Env = Record<string, string | undefined>;

/** A preview publication fails closed: the environment must be named, and nothing may say production. */
export function assertPreviewEnvironment(env: Env) {
  if (["NODE_ENV", "VERCEL_ENV", "VERCEL_TARGET_ENV"].some((key) => env[key] === "production")) throw new Error("Preview publication is not allowed in production.");
  if (!env.HARVEST_ENV || !Object.hasOwn(PREVIEW_HOSTS, env.HARVEST_ENV)) throw new Error("Preview publication needs HARVEST_ENV set to test, local, preview or staging.");
}

/** The database must be on this machine or be the one recorded for that environment in docs/setup/neon-project.json. */
export function assertPreviewTarget(connectionString: string, env: Env) {
  assertPreviewEnvironment(env);
  const address = new URL(connectionString);
  // Any other option can send the connection somewhere else (host, port, options=endpoint=...), so none is accepted.
  if (!["postgres:", "postgresql:"].includes(address.protocol) || [...address.searchParams.keys()].some((key) => key !== "sslmode" && key !== "channel_binding")) {
    throw new Error("Preview publication takes a postgres:// address with sslmode and channel_binding only.");
  }
  // The host the driver will really use; nothing connects here.
  const { host } = new Client({ connectionString });
  if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) return;
  const recorded = PREVIEW_HOSTS[env.HARVEST_ENV as keyof typeof PREVIEW_HOSTS];
  // Neon's pooled address is the direct one with "-pooler" after the endpoint name.
  if (!recorded || host.replace(/^([^.]+)-pooler\./, "$1.") !== recorded) throw new Error("This database is not the one recorded for that environment.");
}

export async function importBible(db: Database, metadata: unknown, source: Buffer, publish: boolean | "preview" = false) {
  const { language, licenseReview, ...version } = bibleManifest.parse(metadata);
  if (publish === "preview") {
    if (!licenseReview.previewPublicationApproved) throw new Error("Preview publication requires a recorded licence review.");
    assertPreviewEnvironment(process.env);
  } else if (publish && !licenseReview.globalPublicationApproved) throw new Error("Global publication requires a recorded licence review.");
  if (createHash("sha256").update(source).digest("hex") !== version.sourceSha256) {
    throw new Error("File digest differs from the reviewed manifest.");
  }
  const { books } = bundle.parse(JSON.parse(source.toString("utf8")));

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.bible_import_language', ${language.code}, true),
      set_config('app.bible_import_version', ${version.code}, true)`);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`harvest-bible:${version.code}`}, 0))`);
    const [existing] = await tx.select().from(bibleVersions).where(eq(bibleVersions.code, version.code));
    if (existing) {
      if (existing.sourceSha256 !== version.sourceSha256 || existing.languageCode !== language.code) {
        throw new Error("Use a new version code for a different source edition or language.");
      }
      if (!publish || existing.status === "published") return { code: version.code, status: existing.status };
      if (existing.status === "retired") throw new Error("This version has been retired.");
      await tx.update(bibleVersions).set({ ...version, licenseReview: licenseReview.reference, status: "published" })
        .where(eq(bibleVersions.code, version.code));
      return { code: version.code, status: "published" } as const;
    }

    const status = publish ? "published" : "draft";
    await tx.insert(bibleLanguages).values(language).onConflictDoNothing();
    await tx.insert(bibleVersions).values({ ...version, languageCode: language.code, licenseReview: licenseReview.reference, status });
    for (const [index, item] of books.entries()) {
      const bookPosition = index + 1;
      const versionCode = version.code;
      await tx.insert(bibleBooks).values({ versionCode, position: bookPosition, code: item.code, name: item.name });
      await tx.insert(bibleChapters).values(item.chapters.map(({ number }) => ({ versionCode, bookPosition, number })));
      const verses = item.chapters.flatMap(({ number, verses }) =>
        verses.map((row) => ({ ...row, versionCode, bookPosition, chapter: number })));
      for (let start = 0; start < verses.length; start += 500) {
        await tx.insert(bibleVerses).values(verses.slice(start, start + 500));
      }
    }
    return { code: version.code, status };
  });
}

async function main() {
  const [manifestPath, sourcePath, flag, ...rest] = process.argv.slice(2);
  if (!manifestPath || !sourcePath || (flag && flag !== "--publish" && flag !== "--publish-preview") || rest.length) {
    throw new Error("Usage: npx tsx scripts/import-bible.ts <manifest.json> <local-text.json[.gz]> [--publish | --publish-preview]");
  }
  const connectionString = process.env.DATABASE_URL_UNPOOLED;
  if (!connectionString) throw new Error("Set DATABASE_URL_UNPOOLED to the migration-owner connection.");
  if (flag === "--publish-preview") assertPreviewTarget(connectionString, process.env);
  const [manifest, source] = await Promise.all([readFile(manifestPath, "utf8"), readBibleSource(sourcePath)]);
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const { code, status } = await importBible(drizzle(pool, { schema }), JSON.parse(manifest), source, flag === "--publish-preview" ? "preview" : flag === "--publish");
    console.log(`Bible version ${code} is ${status}.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    if (error instanceof z.ZodError) console.error("Invalid Bible import input.", error.issues.map(({ path, message }) => ({ path, message })));
    else if (error instanceof SyntaxError) console.error("Invalid JSON in the Bible import files.");
    else console.error(error instanceof Error && !("code" in error) ? error.message : "Bible import failed.");
    process.exitCode = 1;
  });
}
