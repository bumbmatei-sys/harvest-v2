import { writeFile } from "node:fs/promises";
import { deploySiteAddressVars } from "../../src/lib/site-address";
import { parseSender, readEmailProvider, replyAddress } from "../../src/server/email-provider";

// CF-07b: writes cloudflare/wrangler.staging.json (gitignored) for the whole-app staging Worker. It references the
// disposable staging resources by ID only and holds no secrets; deploy it with Wrangler after the OpenNext build and
// `scripts/cf-patch-opennext.mjs`, then inject BETTER_AUTH_SECRET, FILE_GRANT_SECRET and RESEND_API_KEY as Worker
// secrets. The CF-03 harness (tests/cf03/harness-worker.ts) serves the MAILBOX binding through its Mailbox entrypoint.
// Skips by default and in CI.
function setting(name: string, pattern: RegExp) {
  const value = process.env[name];
  if (!value || !pattern.test(value)) throw new Error(`Invalid or missing staging setting ${name}`);
  return value;
}

// The deploy workflow (.github/workflows/cf-staging.yml) sets CF07_DEPLOY_JOB=1; ordinary CI never prepares a deploy.
if (process.env.CF07_PREPARE_STAGING === "1" && (!process.env.CI || process.env.CF07_DEPLOY_JOB === "1")) {
  const name = setting("CF07_STAGING_WORKER", /^[a-z0-9][a-z0-9-]{2,62}$/);
  const origin = setting("CF07_STAGING_ORIGIN", /^https:\/\/[a-z0-9.-]+$/);
  const production = setting("CF07_PRODUCTION_ORIGIN", /^https:\/\/[a-z0-9.-]+$/);
  if (origin === production) throw new Error("The staging Worker needs an isolated origin");
  const hyperdrive = setting("CF07_STAGING_HYPERDRIVE_ID", /^[a-f0-9]{32}$/);
  if (hyperdrive === setting("CF07_PRODUCTION_HYPERDRIVE_ID", /^[a-f0-9]{32}$/)) throw new Error("The staging Worker needs an isolated Hyperdrive");
  // Transactional email (docs/runbooks/email-sending.md). Staging defaults to the Resend path, which the `resend` alias
  // below hands to the test mailbox. "cloudflare" needs a real sender on the onboarded domain in CF07_STAGING_EMAIL_FROM.
  const emailFrom = process.env.CF07_STAGING_EMAIL_FROM || "fixture@example.invalid";
  const emailProvider = readEmailProvider(process.env.CF07_STAGING_EMAIL_PROVIDER);
  const reply = replyAddress(process.env.CF07_STAGING_EMAIL_REPLY_TO);
  if (emailProvider === "cloudflare" && /\.(?:invalid|test|example)$/.test(parseSender(emailFrom).email)) {
    throw new Error("Set CF07_STAGING_EMAIL_FROM to a sender on the onboarded domain before switching staging to Cloudflare");
  }
  // Founder approval 12 Dec 2026: real sign-in codes on staging for the addresses in the STAGING_REAL_EMAIL_ALLOWLIST
  // Worker secret only (set outside the repository). This sender is their From; empty leaves the path absent.
  const realFrom = process.env.CF07_STAGING_REAL_EMAIL_FROM ?? "";
  if (realFrom && /\.(?:invalid|test|example|localhost)$/i.test(parseSender(realFrom).email)) {
    throw new Error("CF07_STAGING_REAL_EMAIL_FROM must be a sender on the onboarded domain");
  }
  const senders = [...new Set([...(emailProvider === "cloudflare" ? [parseSender(emailFrom).email] : []), ...(realFrom ? [parseSender(realFrom).email] : [])])];
  // The street map (docs/plans/street-map-tiles.md): optional. The bucket is private and bound only once a file is named, so a deploy never
  // depends on it while the map is off.
  const mapFile = process.env.CF07_STAGING_MAP_FILE;
  if (mapFile) setting("CF07_STAGING_MAP_FILE", /^streets-\d{4}-\d{2}\.pmtiles$/);
  const mapBucket = mapFile ? setting("CF07_STAGING_MAP_BUCKET", /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/) : "";
  const config = {
    name, main: "worker/app-worker.mjs",
    // The OpenNext server handler is its own module, loaded by the first page request (scripts/cf-split-server.mjs).
    find_additional_modules: true, rules: [{ type: "ESModule", globs: ["**/server.mjs"] }], compatibility_date: "2026-11-19",
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    // Public on workers.dev only when explicitly requested for a hosted run; otherwise unreachable.
    workers_dev: process.env.CF07_STAGING_WORKERS_DEV === "1", preview_urls: false,
    // CF07_STAGING_SKIP_ASSETS=1 deploys without static assets for an operator whose proxy rewrites Authorization (the
    // asset upload uses its own session token). Rendered pages still run; static files and the manifest are then absent.
    ...(process.env.CF07_STAGING_SKIP_ASSETS === "1" ? {} : { assets: { binding: "ASSETS", directory: "../.open-next/assets", html_handling: "none" } }),
    alias: { resend: "../tests/cf07/resend-mailbox.mjs", "server-only": "./server-only.mjs" },
    vars: {
      HARVEST_ENV: "staging", BETTER_AUTH_URL: origin, HARVEST_PRODUCTION_ORIGIN: production,
      // Marketing site, old addresses that redirect here, and a shared sign-in cookie domain: all optional.
      ...deploySiteAddressVars(process.env, "CF07_STAGING", origin),
      APP_DATABASE_NAME: setting("CF07_STAGING_DATABASE", /^[a-zA-Z0-9_-]+$/), EMAIL_FROM: emailFrom,
      EMAIL_PROVIDER: emailProvider, ...(reply ? { EMAIL_REPLY_TO: reply } : {}), NEXT_TELEMETRY_DISABLED: "1", ...(realFrom ? { STAGING_REAL_EMAIL_FROM: realFrom } : {}),
      // Speed reports from real visits (POST /api/vitals, docs/performance/2026-12-13-speed-baseline.md). Founder, 13 Dec 2026: staging
      // only; production stays off until it has a rate-limit rule.
      HARVEST_WEB_VITALS: "enabled",
      // Founder, 13 Dec 2026: every screen on for staging (src/server/staging-screens.ts opens the screen gates). These switches open the screens
      // that need their own flag as well: event check-in, newsletter automations (their sending worker stays off), live comments and the live
      // control room, and public read-only links to Docs. Nothing here sends anything outside Harvest.
      HARVEST_EVENT_CHECKINS: "1", HARVEST_NEWSLETTER_AUTOMATIONS: "1", HARVEST_COMMUNITY_LIVE_COMMENTS: "enabled",
      HARVEST_COMMUNITY_LIVE_CONTROL_ROOM: "enabled", HARVEST_DOCS_PUBLIC: "synthetic",
      // "Report" on public pages: a row for Harvest's own review, nothing sent.
      HARVEST_PUBLIC_REPORTS: "enabled",
    },
    hyperdrive: [{ binding: "APP_HYPERDRIVE", id: hyperdrive }],
    r2_buckets: [{ binding: "FILES", bucket_name: setting("CF07_STAGING_BUCKET", /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/) },
      ...(mapBucket ? [{ binding: "MAP_TILES", bucket_name: mapBucket }] : [])],
    // Cloudflare Email Service, restricted to the staging sender addresses; declared only when one of them uses it. No
    // destination list here: the allowed recipients are the Worker secret, checked in the app (src/server/email.ts).
    ...(senders.length ? { send_email: [{ name: "SEND_EMAIL", allowed_sender_addresses: senders }] } : {}),
    services: [{ binding: "MAILBOX", service: setting("CF07_STAGING_MAILBOX_SERVICE", /^[a-z0-9][a-z0-9-]+$/), entrypoint: "Mailbox" }],
    observability: { enabled: true, logs: { enabled: true, invocation_logs: false } },
    // The OpenNext bundle's source maps are about 62 MiB, above the 60 MiB upload limit (error 10021).
    upload_source_maps: false,
    // Minified, the bundle started in about 620 ms on Cloudflare (26 Nov); by 12 Dec it failed the 1 s startup limit until
    // the server handler became a separate module (scripts/cf-split-server.mjs). scripts/cf-check-startup.mjs guards it.
    minify: true,
    // Run next to the Neon database (aws-eu-central-1): each page makes several sequential queries, so a Worker in a
    // distant colo paid an ocean round trip per query (p50 1.78 s from Chicago, 0.63 s with this hint; 26 Nov).
    placement: { region: "aws:eu-central-1" },
  };
  await writeFile("cloudflare/wrangler.staging.json", `${JSON.stringify(config, null, 2)}\n`);
  console.log("cloudflare/wrangler.staging.json");
} else {
  console.log("CF-07 staging preparation skipped");
}
