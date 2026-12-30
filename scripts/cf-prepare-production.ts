import { readFile, writeFile } from "node:fs/promises";
import { deploySiteAddressVars } from "../src/lib/site-address";
import { parseSender, replyAddress, readEmailProvider } from "../src/server/email-provider";

// CF-08 (prepared, not activated): writes the Wrangler config for the PRODUCTION Worker from cloudflare/production.json
// (IDs and names only, no secrets), and the config for deploying the pre-built bundle. Mirrors
// tests/cf07/prepare-staging.ts, but fails closed: it refuses the committed placeholders, anything that names or equals a
// staging resource, a workers.dev origin, a test-only mailbox or alias, and a staging.json whose production guards do not
// name the same production origin and Hyperdrive. Runtime secrets are retrieved from the account Secrets Store;
// only store IDs and names are in the generated config. Nothing runs unless CF08_PREPARE_PRODUCTION=1, and in CI only inside the
// production workflow (CF08_DEPLOY_JOB=1).
type Settings = Record<string, unknown>;

export const PLACEMENT_REGION = "aws:eu-central-1";

function read(settings: Settings, name: string, pattern: RegExp) {
  const value = settings[name];
  if (typeof value !== "string" || !pattern.test(value)) throw new Error(`Invalid or missing production setting ${name}`);
  return value;
}

const reservedHost = /(?:^|\.)(?:invalid|test|example|localhost|local)$|(?:^|\.)example\.(?:com|net|org)$|\.workers\.dev$|staging/;

export function productionConfig(production: Settings, staging: Settings) {
  const name = read(production, "CF08_PRODUCTION_WORKER", /^[a-z0-9][a-z0-9-]{2,62}$/);
  if (name.includes("staging") || name === staging.CF07_STAGING_WORKER || name === staging.CF07_STAGING_MAILBOX_SERVICE) {
    throw new Error("The production Worker needs its own name");
  }
  const origin = read(production, "CF08_PRODUCTION_ORIGIN", /^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/);
  if (reservedHost.test(new URL(origin).hostname) || origin === staging.CF07_STAGING_ORIGIN) {
    throw new Error("Set CF08_PRODUCTION_ORIGIN to the real production origin (placeholder, test, workers.dev or staging origin refused)");
  }
  // Staging and test only: production ministries follow the founder's defaults and their own switches.
  if (Object.keys(production).some((key) => key.endsWith("PEOPLE_FEATURES"))) {
    throw new Error("HARVEST_PEOPLE_FEATURES is for staging and tests; remove it from the production settings");
  }
  const hyperdrive = read(production, "CF08_PRODUCTION_HYPERDRIVE_ID", /^[a-f0-9]{32}$/);
  if (/^0+$/.test(hyperdrive) || hyperdrive === staging.CF07_STAGING_HYPERDRIVE_ID) {
    throw new Error("Set CF08_PRODUCTION_HYPERDRIVE_ID to the production Hyperdrive (placeholder or staging Hyperdrive refused)");
  }
  // The staging guards compare against these values; they must name the real production resources too.
  if (staging.CF07_PRODUCTION_ORIGIN !== origin || staging.CF07_PRODUCTION_HYPERDRIVE_ID !== hyperdrive) {
    throw new Error("cloudflare/staging.json must name the same production origin and Hyperdrive");
  }
  const bucket = read(production, "CF08_PRODUCTION_BUCKET", /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);
  if (bucket.includes("staging") || bucket === staging.CF07_STAGING_BUCKET) throw new Error("The production Worker needs its own bucket");
  const secretsStore = read(production, "CF08_PRODUCTION_SECRETS_STORE_ID", /^[a-f0-9]{32}$/);
  if (/^0+$/.test(secretsStore)) throw new Error("Set CF08_PRODUCTION_SECRETS_STORE_ID to the production secrets store");
  const from = read(production, "CF08_PRODUCTION_EMAIL_FROM", /^[^\n<>@]*<?[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}>?$/i);
  const fromHost = /@([a-z0-9.-]+)>?$/i.exec(from)?.[1]?.toLowerCase() ?? "";
  if (reservedHost.test(fromHost)) throw new Error("Set CF08_PRODUCTION_EMAIL_FROM to the verified production sender");
  // Where replies go: its own optional setting, never a placeholder or test host.
  const replySetting = production.CF08_PRODUCTION_EMAIL_REPLY_TO ?? "";
  let reply: string | undefined;
  try { reply = replyAddress(typeof replySetting === "string" ? replySetting : "invalid"); } catch { throw new Error("Invalid production setting CF08_PRODUCTION_EMAIL_REPLY_TO"); }
  if (reply && reservedHost.test(reply.slice(reply.lastIndexOf("@") + 1).toLowerCase())) throw new Error("Invalid production setting CF08_PRODUCTION_EMAIL_REPLY_TO");
  // Founder decision 11 Dec: Cloudflare Email Service sends transactional mail, Resend is the backup. The binding is
  // declared now; sending through it stays off until CF08_PRODUCTION_EMAIL_PROVIDER is "cloudflare" (runbook:
  // docs/runbooks/email-sending.md). Unset means "resend".
  const providerSetting = production.CF08_PRODUCTION_EMAIL_PROVIDER;
  if (providerSetting !== undefined && typeof providerSetting !== "string") throw new Error("Invalid production setting CF08_PRODUCTION_EMAIL_PROVIDER");
  let provider: ReturnType<typeof readEmailProvider>;
  try { provider = readEmailProvider(providerSetting); } catch { throw new Error("Invalid production setting CF08_PRODUCTION_EMAIL_PROVIDER"); }
  // "Report" on public pages. Named in cloudflare/production.json and off until those pages are activated.
  const reports = production.CF08_PRODUCTION_PUBLIC_REPORTS ?? "disabled";
  if (reports !== "enabled" && reports !== "disabled") throw new Error("Invalid production setting CF08_PRODUCTION_PUBLIC_REPORTS");
  // The first week totals report. Named in cloudflare/production.json and off until the privacy review.
  const totals = production.CF08_PRODUCTION_TOTALS_REPORT ?? "disabled";
  if (totals !== "enabled" && totals !== "disabled") throw new Error("Invalid production setting CF08_PRODUCTION_TOTALS_REPORT");
  // Marketing site, old addresses that redirect here, and a shared sign-in cookie domain: all optional. None may be a
  // placeholder, test or staging host, and a shared cookie domain must not also cover the staging app.
  const stagingHost = typeof staging.CF07_STAGING_ORIGIN === "string" ? URL.parse(staging.CF07_STAGING_ORIGIN)?.hostname : undefined;
  const ipHost = (host: string) => host.startsWith("[") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
  const siteVars = deploySiteAddressVars(production, "CF08_PRODUCTION", origin, (host, kind) => reservedHost.test(host) || ipHost(host) ||
    (stagingHost !== undefined && (stagingHost === host || (kind === "cookie" && stagingHost.endsWith(`.${host}`)))));
  return {
    name, main: "worker/app-worker.mjs",
    // The OpenNext server handler is its own module, loaded by the first page request (scripts/cf-split-server.mjs).
    find_additional_modules: true, rules: [{ type: "ESModule", globs: ["**/server.mjs"] }], compatibility_date: "2026-11-19",
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    // Reachable only on the production custom domain, which the founder attaches at cut-over (no routes here, so a
    // deploy never touches DNS). The app answers 421 on any other origin.
    workers_dev: false, preview_urls: false,
    assets: { binding: "ASSETS", directory: "../.open-next/assets", html_handling: "none" },
    // No `resend` alias and no MAILBOX service: production uses the real email provider.
    alias: { "server-only": "./server-only.mjs" },
    vars: {
      HARVEST_ENV: "production", BETTER_AUTH_URL: origin, HARVEST_PRODUCTION_ORIGIN: origin,
      ...siteVars,
      APP_DATABASE_NAME: read(production, "CF08_PRODUCTION_DATABASE", /^[a-zA-Z0-9_-]+$/), EMAIL_FROM: from,
      EMAIL_PROVIDER: provider, ...(reply ? { EMAIL_REPLY_TO: reply } : {}), NEXT_TELEMETRY_DISABLED: "1", HARVEST_PUBLIC_REPORTS: reports, HARVEST_TOTALS_REPORT: totals,
    },
    hyperdrive: [{ binding: "APP_HYPERDRIVE", id: hyperdrive }],
    r2_buckets: [{ binding: "FILES", bucket_name: bucket }],
    secrets_store_secrets: [
      { binding: "PRODUCTION_AUTH_SECRET_STORE", store_id: secretsStore, secret_name: "HARVEST_PRODUCTION_BETTER_AUTH_SECRET" },
      { binding: "PRODUCTION_FILE_GRANT_SECRET_STORE", store_id: secretsStore, secret_name: "HARVEST_PRODUCTION_FILE_GRANT_SECRET" },
      { binding: "PRODUCTION_RESEND_KEY_STORE", store_id: secretsStore, secret_name: "RESEND_API_KEY" },
    ],
    // Cloudflare Email Service, restricted to the one sender address from EMAIL_FROM. Declared only once the provider is
    // switched, so a deploy on Resend never depends on an onboarded sending domain.
    ...(provider === "cloudflare" ? { send_email: [{ name: "SEND_EMAIL", allowed_sender_addresses: [parseSender(from).email] }] } : {}),
    observability: { enabled: true, logs: { enabled: true, invocation_logs: false } },
    upload_source_maps: false,
    minify: true,
    // Next to the Neon database (aws-eu-central-1); see the staging load profile in docs/setup/cloudflare-staging.md.
    placement: { region: PLACEMENT_REGION },
  };
}

/** The config for deploying the bundle that `wrangler deploy --dry-run --outdir` produced in the secret-free build job. */
export function bundledConfig(config: ReturnType<typeof productionConfig>) {
  const rest: Partial<typeof config> = { ...config };
  delete rest.alias; delete rest.minify;
  return { ...rest, main: "app-worker.js", no_bundle: true, assets: { ...config.assets, directory: "./assets" } };
}

async function json(path: string) { return JSON.parse(await readFile(path, "utf8")) as Settings; }

if (process.env.CF08_PREPARE_PRODUCTION === "1" && (!process.env.CI || process.env.CF08_DEPLOY_JOB === "1")) {
  const config = productionConfig(await json("cloudflare/production.json"), await json("cloudflare/staging.json"));
  const bundledDirectory = process.argv[2] === "--bundled" ? process.argv[3] : undefined;
  if (bundledDirectory) {
    await writeFile(`${bundledDirectory}/wrangler.json`, `${JSON.stringify(bundledConfig(config), null, 2)}\n`);
    console.log(`${bundledDirectory}/wrangler.json`);
  } else {
    await writeFile("cloudflare/wrangler.production.json", `${JSON.stringify(config, null, 2)}\n`);
    console.log("cloudflare/wrangler.production.json");
  }
} else {
  console.log("CF-08 production preparation skipped");
}
