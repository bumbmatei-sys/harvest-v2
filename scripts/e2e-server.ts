import { spawn, type SpawnOptions } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { testDatabase } from "../tests/database";
import { storageMock } from "../tests/storage-mock";
import { readFile, writeFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";
import { importBible, readBibleSource } from "./import-bible";
const productionBuild = process.env.E2E_SERVER === "production";
const skipBuild = productionBuild && process.env.E2E_SKIP_BUILD === "1";
if (productionBuild && (process.env.VERCEL_ENV !== undefined || process.env.VERCEL_TARGET_ENV !== undefined)) {
  throw new Error("The E2E production runner requires a local test environment.");
}
if (skipBuild) {
  const buildIdPath = ".next/e2e/BUILD_ID";
  const manifestPath = ".next/e2e/build-manifest.json";
  if (!existsSync(buildIdPath)) {
    throw new Error(`E2E_SKIP_BUILD=1 requires a prebuilt artifact at ${buildIdPath}, but the file is missing.`);
  }
  const buildId = readFileSync(buildIdPath, "utf8").trim();
  if (!buildId || !/^[A-Za-z0-9._-]+$/.test(buildId)) {
    throw new Error(`E2E_SKIP_BUILD=1 found a corrupt or empty ${buildIdPath}: ${JSON.stringify(buildId)}.`);
  }
  if (!existsSync(manifestPath)) {
    throw new Error(`E2E_SKIP_BUILD=1 requires ${manifestPath}, but the file is missing.`);
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("expected a JSON object");
    }
  } catch (error) {
    throw new Error(`E2E_SKIP_BUILD=1 found a corrupt ${manifestPath}: ${error instanceof Error ? error.message : String(error)}.`);
  }
}
// The offline screen's script and PDF worker are built, never committed; the service worker cannot install without them.
await import("./generate-offline");
const database = await testDatabase();
// The reader and the Home verse read the committed King James text, as a preview does.
process.env.HARVEST_ENV ??= "test";
await importBible(drizzle(database.admin, { schema }), JSON.parse(await readFile("data/bible/kjv.manifest.json", "utf8")), await readBibleSource("data/bible/kjv.json.gz"), "preview");
const storage = await storageMock();
// Browser tests may simulate a slow database (for loading states) on this disposable DB only.
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.database`, database.appURL, { mode: 0o600 });
// Browser specs that must seed rows the app role cannot write (for example Events placements) read this privileged URL; it never leaves the disposable database.
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, database.admin.options.connectionString ?? "", { mode: 0o600 });
const connectKey=randomBytes(32).toString("hex");
if(process.env.HARVEST_E2E_MAILBOX)await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.connect-worker`,JSON.stringify({DATABASE_URL:database.appURL,HARVEST_CONNECT_TEST_KEY:connectKey}),{mode:0o600});
// QA-2: the test sign-in shortcut is open on this local test server only (HARVEST_ENV=test, loopback origin, harvest_test database).
const qaPreviewToken = randomBytes(32).toString("hex");
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.qa-token`, qaPreviewToken, { mode: 0o600 });
// C15c: browser specs sign community unsubscribe tokens with this throwaway secret (it exists for this test server only).
const authSecret = randomBytes(48).toString("base64url");
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.auth-secret`, authSecret, { mode: 0o600 });
const formsKey=randomBytes(32).toString("hex");
// Newsletter click-link specs sign a synthetic redirect token with the server's newsletter token key; the file never leaves this machine.
const newsletterTokenKey = randomBytes(32).toString("hex");
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.newsletter-key`, newsletterTokenKey, { mode: 0o600 });
const crmContactKey = randomBytes(32).toString("hex"), crmLookupKey = randomBytes(32).toString("hex");
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.crm-keys`, JSON.stringify({ CRM_CONTACT_KEK_V1: crmContactKey, CRM_LOOKUP_KEY_V1: crmLookupKey }), { mode: 0o600 });
const bioKey=randomBytes(32).toString("hex");
// Another port can be used when 3100 is busy: E2E_PORT here and in playwright.config.ts (the default stays 3100).
const port = process.env.E2E_PORT ?? "3100";
const env: NodeJS.ProcessEnv = { ...process.env,
  // Next still compiles and serves optimized assets in test mode. Runtime checks for
  // synthetic-only features must see test mode, and Next must ignore .env.local.
  ...(productionBuild ? { NODE_ENV: "test", E2E_SERVER: "production" } : {}),
  // Override any real credentials and avoid reading live .env.local during browser tests.
  HARVEST_CONNECT_INTAKE: "synthetic", HARVEST_CONNECT_TEST_KEY: connectKey,
  // Hosted CRM forms run in synthetic mode only against this disposable harvest_test database; production stays hard-off in code.
  HARVEST_CRM_FORMS: "synthetic", HARVEST_CRM_FORMS_TEST_KEY: formsKey,
  // Link in bio "Message me": synthetic mode against this disposable database only; nothing is ever sent.
  HARVEST_LINK_IN_BIO_MESSAGES: "synthetic", HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY: bioKey,
  // Book a meeting: synthetic mode on this disposable database, with a throwaway key; no mail is ever sent.
  HARVEST_BOOKING: "synthetic", HARVEST_BOOKING_TEST_KEY: randomBytes(32).toString("hex"),
  HARVEST_ENV: "test", QA_PREVIEW_TOKEN: qaPreviewToken, SUPPORT_EMAIL: "support@example.test",
  // The street map's tile file: the browser test answers this address from tests/fixtures/map/city.pmtiles; nothing is served otherwise.
  NEXT_PUBLIC_MAP_TILES: "/map-dev/city.pmtiles",
  DATABASE_URL: database.appURL, DATABASE_URL_UNPOOLED: "", BETTER_AUTH_SECRET: authSecret,
  BETTER_AUTH_URL: `http://127.0.0.1:${port}`, RESEND_API_KEY: "re_e2e_mock_only", EMAIL_FROM: "Harvest <test@example.invalid>",
  // Hosted newsletter sign-ups sign their confirmation links with this key; the message goes to the in-memory fake sink only.
  HARVEST_NEWSLETTER_TOKEN_KEY: newsletterTokenKey,
  HARVEST_NEWSLETTER_SUPPRESSION_KEYS: JSON.stringify([randomBytes(32).toString("hex")]),
  // CRM contact details are stored only sealed (HC-DEC5): random, test-only encryption and fingerprint keys for this run.
  CRM_CONTACT_KEK_V1: crmContactKey, CRM_LOOKUP_KEY_V1: crmLookupKey, HARVEST_STAFF_CHECK_KEY_V1: randomBytes(32).toString("hex"),
  HARVEST_E2E_MOCK_EMAIL: "1", NEXT_TELEMETRY_DISABLED: "1",
  // The dev server compiles routes on demand and holds them in memory for the whole run; give it room so a long shard is not killed or starved (ECONNRESET, "destination stream errored").
  NODE_OPTIONS: productionBuild ? process.env.NODE_OPTIONS : `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=3072`.trim(),
  FILE_GRANT_SECRET: process.env.CI ? process.env.FILE_GRANT_SECRET || randomBytes(32).toString("hex") : randomBytes(32).toString("hex"),
  FILES_REQUIRE_SCAN_PRIVATE: "false",
  // The first week totals page is off everywhere until the privacy review; the browser test server opens it on its throwaway database.
  HARVEST_TOTALS_REPORT: "enabled",
  // The public PDFs block is offered only where uploads are checked; browser tests mark their files as checked themselves.
  HARVEST_PUBLIC_FILE_SCAN: "enabled",
  // The virus check with its pretend scanner: a test file's own content says what it answers, anything else is clean at once.
  HARVEST_FILE_SCAN: "test",
  // Newsletter automations are hard-off by default; the browser tests turn them on (entering and stopping only; nothing is sent).
  HARVEST_NEWSLETTER_AUTOMATIONS: "1",
  // Event check-in (screens and, once merged, the server routes of PR #479) is off by default; the browser tests turn it on. The check-in spec stubs the three routes.
  HARVEST_EVENT_CHECKINS: "1",
  // Community Live comments, control room and prayer requests are hard-off in production; the browser tests turn them on against this disposable
  // database only, with a throwaway prayer encryption key for this run.
  HARVEST_COMMUNITY_LIVE_COMMENTS: "enabled", HARVEST_COMMUNITY_LIVE_CONTROL_ROOM: "enabled", HARVEST_COMMUNITY_LIVE_PRAYER: "enabled",
  LIVE_PRAYER_KEK_V1: randomBytes(32).toString("hex"),
  // HC-18 church referrals: synthetic mode against this disposable database only (the Connect test key above seals the details); nothing is ever sent.
  HARVEST_CHURCH_REFERRALS: "synthetic",
  S3_ENDPOINT: storage.config.endpoint, S3_BUCKET: storage.config.bucket, S3_REGION: storage.config.region,
  S3_ACCESS_KEY_ID: storage.config.accessKeyId, S3_SECRET_ACCESS_KEY: storage.config.secretAccessKey,
};
// A spec that needs a second server of the same build (the website address: website-address.spec.ts) reads what this run set. Only the values set here, never inherited ones.
if (process.env.HARVEST_E2E_MAILBOX) await writeFile(`${process.env.HARVEST_E2E_MAILBOX}.server-env`, JSON.stringify(Object.fromEntries(Object.entries(env).filter(([key, value]) => process.env[key] !== value || key === "HARVEST_ENV" || key === "NODE_ENV" || key === "E2E_SERVER"))), { mode: 0o600 });
if (productionBuild && !skipBuild) {
  const build = spawn("npm", ["run", "build"], { env, stdio: "inherit" });
  await new Promise<void>((resolve, reject) => {
    build.once("error", reject);
    build.once("exit", (code) => code === 0 ? resolve() : reject(new Error("E2E production build failed")));
  }).catch(async (error) => {
    await storage.close();
    await database.close();
    throw error;
  });
}
const args = productionBuild ? ["start"] : ["dev", process.env.E2E_WEBPACK ? "--webpack" : "--turbopack"];
const serverOptions: SpawnOptions = { stdio: ["ignore", "pipe", "pipe"], env };
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args, "--hostname", "127.0.0.1", "--port", port], serverOptions);
// The output still reaches this terminal. Known dev-server chunk failures are also noted in a file next to the mailbox, so a spec can tell a dev-only
// hydration mismatch (which follows them) from a real one.
const devErrors = process.env.HARVEST_E2E_MAILBOX ? `${process.env.HARVEST_E2E_MAILBOX}.dev-errors` : null;
// Each line is "<epoch ms> <message>"; the file starts empty for every server run, so a spec sees only this run's failures.
if (devErrors) writeFileSync(devErrors, "", { mode: 0o600 });
const devErrorPattern = /__webpack_modules__\[moduleId\] is not a function|destination stream errored/;
for (const [stream, sink] of [[child.stdout, process.stdout], [child.stderr, process.stderr]] as const) stream?.on("data", (chunk: Buffer) => {
  sink.write(chunk);
  if (devErrors) for (const line of chunk.toString("utf8").split("\n")) if (devErrorPattern.test(line)) appendFileSync(devErrors, `${Date.now()} ${line.slice(0, 200)}\n`, { mode: 0o600 });
});
let stopping = false;
// Best-effort warm-up: the first request to a route compiles it, which on a busy runner can exceed a test's patience. Compile the common public and API routes once, before the first spec.
if (!productionBuild) void (async () => {
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`${base}/sign-in`)).ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 1000)); }
  for (const path of ["/sign-in", "/workspaces", "/api/workspaces", "/l/warm-up", "/f/warm-up", "/api/f/warm-up", "/subscribe/warm-up", "/communities/warm-up", "/discover"]) {
    try { await fetch(`${base}${path}`, { redirect: "manual" }); } catch { /* warm-up only */ }
  }
})();
async function stop() {
  if (stopping) return; stopping = true;
  child.kill("SIGTERM");
  await new Promise<void>((resolve) => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else child.once("exit", () => resolve()); });
  await storage.close(); await database.close(); process.exit(0);
}
process.once("SIGTERM", () => void stop()); process.once("SIGINT", () => void stop());
child.once("exit", () => { if (!stopping) void Promise.all([storage.close(), database.close()]).finally(() => process.exit(1)); });
