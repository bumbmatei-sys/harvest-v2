// The local app both speed measurements run against: a disposable Postgres, the demo ministry for a synthetic account, and `next start` on the
// built app with the local test sign-in. Nothing here touches staging, production or any real account.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { testDatabase } from "../database";
import { delayedDatabase } from "./db-delay";
import { storageMock } from "../storage-mock";
import { betaCounts, bigCounts, seedBigMinistry } from "./big-ministry";
import { seedDemoMinistry } from "../../scripts/demo-ministry-data";

export async function startLocalApp(port: number, extraEnv: Record<string, string> = {}) {
  const base = `http://127.0.0.1:${port}`;
  // Without TEST_DATABASE_URL this starts the browser tests' embedded Postgres; with it (a local harvest_test* admin URL), that server is used.
  const database = await testDatabase();
  const storage = await storageMock();
  // HARVEST_PERF_DB_MS adds a round-trip delay between the server and the database; the seed below talks to it directly.
  const delayMs = Number(process.env.HARVEST_PERF_DB_MS ?? 0);
  const relay = delayMs > 0 ? await delayedDatabase(database.appURL, delayMs) : null;
  const authSecret = randomBytes(48).toString("base64url"), qaToken = randomBytes(32).toString("hex");
  // The same module switches the browser tests turn on, so every section the registry offers is reachable.
  const flags = {
    HARVEST_CONNECT_INTAKE: "synthetic", HARVEST_CONNECT_TEST_KEY: randomBytes(32).toString("hex"),
    HARVEST_CRM_FORMS: "synthetic", HARVEST_CRM_FORMS_TEST_KEY: randomBytes(32).toString("hex"),
    HARVEST_LINK_IN_BIO_MESSAGES: "synthetic", HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY: randomBytes(32).toString("hex"),
    HARVEST_NEWSLETTER_AUTOMATIONS: "1", HARVEST_EVENT_CHECKINS: "1", HARVEST_CHURCH_REFERRALS: "synthetic",
    HARVEST_NEWSLETTER_TOKEN_KEY: randomBytes(32).toString("hex"),
    // CRM contact details are stored only sealed: random, local-only keys shared by the seed (this process) and the server.
    CRM_CONTACT_KEK_V1: randomBytes(32).toString("hex"), CRM_LOOKUP_KEY_V1: randomBytes(32).toString("hex"), HARVEST_NEWSLETTER_SUPPRESSION_KEYS: JSON.stringify([randomBytes(32).toString("hex")]),
  };
  // Built from an allowlist, so no provider key or other secret from the developer's shell reaches this local server.
  const passThrough = Object.fromEntries(["PATH", "HOME", "TMPDIR", "LANG", "TZ"].flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]]]));
  // NODE_ENV=test is what the local test sign-in shortcut requires; it serves the same optimized build (as the browser tests' production mode does).
  const env: NodeJS.ProcessEnv = {
    ...passThrough, ...flags, NODE_ENV: "test", HARVEST_ENV: "test", NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: relay?.url ?? database.appURL, DATABASE_URL_UNPOOLED: "", BETTER_AUTH_SECRET: authSecret, BETTER_AUTH_URL: base, QA_PREVIEW_TOKEN: qaToken,
    RESEND_API_KEY: "re_perf_mock_only", EMAIL_FROM: "Harvest <test@example.invalid>",
    LIVE_PRAYER_KEK_V1: randomBytes(32).toString("hex"),
    FILE_GRANT_SECRET: randomBytes(32).toString("hex"), FILES_REQUIRE_SCAN_PRIVATE: "false",
    S3_ENDPOINT: storage.config.endpoint, S3_BUCKET: storage.config.bucket, S3_REGION: storage.config.region,
    S3_ACCESS_KEY_ID: storage.config.accessKeyId, S3_SECRET_ACCESS_KEY: storage.config.secretAccessKey,
    ...extraEnv,
  };
  for (const [key, value] of Object.entries(flags)) process.env[key] = value;

  const email = `perf-${randomUUID()}@example.invalid`, ownerId = randomUUID();
  await database.admin.query("insert into users (id, name, email, email_verified) values ($1, 'Perf Sample 01', $2, true)", [ownerId, email]);
  const seeded = await seedDemoMinistry(database.db, ownerId, { admin: database.admin });
  const tenantId = seeded.tenantId;
  // HARVEST_PERF_BIG=1 adds the big ministry's data, HARVEST_PERF_BIG=beta a beta-sized ministry's (tests/perf/big-ministry.ts).
  const size = process.env.HARVEST_PERF_BIG;
  if (size === "1" || size === "beta") await seedBigMinistry(database.admin, tenantId, ownerId, size === "beta" ? betaCounts : bigCounts);

  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env, stdio: ["ignore", "pipe", "pipe"] });
  let serverLog = "";
  server.stdout?.on("data", (chunk: Buffer) => { serverLog += chunk; });
  server.stderr?.on("data", (chunk: Buffer) => { serverLog += chunk; });
  async function close() {
    server.kill("SIGTERM");
    relay?.close(); await storage.close(); await database.close();
  }
  try {
    for (let i = 0; ; i++) {
      try { if ((await fetch(`${base}/sign-in`)).ok) break; } catch { /* not up yet */ }
      if (i > 120) throw new Error(`server did not start:\n${serverLog.slice(-2000)}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch (error) { await close(); throw error; }
  return { base, database, qaToken, email, ownerId, seeded, tenantId, close, log: () => serverLog.slice(-2000) };
}
