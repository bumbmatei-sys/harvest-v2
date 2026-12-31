import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// U01-02: docs/setup/switches.md and the code name the same switches. A switch is a HARVEST_ variable, a variable the code compares with an on/off
// value, a *_ENABLED or *_DISABLED variable, or a boolean constant exported from the code.

/** HARVEST_ names that turn nothing on or off. */
const settings: Record<string, string> = {
  HARVEST_PRODUCTION_BETTER_AUTH_SECRET: "production auth secret name in Secrets Store", HARVEST_PRODUCTION_FILE_GRANT_SECRET: "production file grant secret name in Secrets Store",
  HARVEST_SIGNIN_SEND_PER_MINUTE: "sign-in limit", HARVEST_SIGNIN_SEND_PER_HOUR: "sign-in limit", HARVEST_SIGNIN_CHECK_PER_MINUTE: "sign-in limit",
  HARVEST_SIGNIN_REQUESTS_PER_MINUTE: "sign-in limit", HARVEST_SIGNIN_MAILS_PER_DAY: "sign-in limit",
  HARVEST_ANALYZE: "bundle report tooling", HARVEST_PERF_ROUTES: "bundle report tooling", HARVEST_THEME_NAMES: "palette build tooling",
  HARVEST_APP_VERSION: "build information", HARVEST_WORKER_BUILD: "build information", HARVEST_SKIP_BUILD_TYPE_CHECK: "build information", GITHUB_ACTIONS: "set by GitHub on its own machines", HARVEST_LIMIT: "a constant in the files screen",
  HARVEST_COMMUNITY_FEEDBACK_CERT: "provider certificate", HARVEST_COMMUNITY_FEEDBACK_CERT_URL: "provider address", HARVEST_COMMUNITY_FEEDBACK_TOPIC: "provider topic",
  HARVEST_NEWSLETTER_CALLBACK_KEY: "key", HARVEST_NEWSLETTER_SUPPRESSION_KEYS: "key", HARVEST_NEWSLETTER_TOKEN_KEY: "key", HARVEST_NEWSLETTER_ORIGIN: "address",
  HARVEST_CONNECT_TEST_KEY: "test key", HARVEST_CRM_FORMS_TEST_KEY: "test key", HARVEST_LINK_IN_BIO_MESSAGES_TEST_KEY: "test key", HARVEST_BOOKING_TEST_KEY: "test key",
  HARVEST_COMMUNITY_TEST_MAILBOX: "test mailbox file", HARVEST_CONNECT_TEST_MAILBOX: "test mailbox file",
  HARVEST_DEMO_ADMIN_URL: "demo seed database", HARVEST_DEMO_OWNER_EMAIL: "demo seed owner",
  CI: "set by the build runner", NODE_ENV: "set by the runtime", VERCEL: "set by the host",
  CF08_DEPLOY_JOB: "deploy job marker", CF08_PREPARE_PRODUCTION: "deploy preparation marker",
  CF07_DEPLOY_JOB: "staging deploy job marker", CF07_PREPARE_STAGING: "staging preparation marker", CF07_RUN_LOAD: "staging load run",
  CF07_RUN_STAGING: "staging check run", CF07_STAGING_SKIP_ASSETS: "staging deploy tooling", CF07_STAGING_WORKERS_DEV: "staging deploy tooling",
};

const sources = execFileSync("git", ["ls-files", "src", "scripts", "cloudflare", "next.config.ts", "tests/cf07"]).toString().split("\n")
  .filter((file) => /\.(ts|tsx|mjs|js|json|in)$/.test(file)).map((file) => readFileSync(file, "utf8"));
const list = readFileSync("docs/setup/switches.md", "utf8");

function inCode() {
  const found = new Set<string>();
  const patterns = [
    /\b(HARVEST_[A-Z0-9_]+)\b/g,
    /\b([A-Z][A-Z0-9_]+)\b["'\]]*\s*[!=]==?\s*["'](?:1|0|true|false|enabled|disabled|on|off|test|synthetic|enforced)["']/g,
    /env\??\.([A-Z][A-Z0-9_]*(?:_ENABLED|_DISABLED))\b/g,
    /env\??\.?\[["']([A-Z][A-Z0-9_]+(?:_ENABLED|_DISABLED))["']\]/g,
    /export const ([A-Z][A-Z0-9_]+)(?:: boolean)? = (?:true|false)\b/g,
  ];
  for (const source of sources) for (const pattern of patterns) for (const match of source.matchAll(pattern)) found.add(match[1]);
  return found;
}

describe("the switch list", () => {
  const code = inCode();

  it("names every switch the code reads", () => {
    const missing = [...code].filter((name) => !(name in settings) && !new RegExp(`\\b${name}\\b`).test(list)).sort();
    expect(missing).toEqual([]);
  });

  it("names nothing the code no longer has", () => {
    // Backticked capital names, with or without a value ("`NAME=1`").
    const listed = [...list.matchAll(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(?:=[^`]*)?`/g)].map((match) => match[1]);
    expect(listed.length).toBeGreaterThan(80);
    const gone = [...new Set(listed)].filter((name) => !sources.some((source) => new RegExp(`\\b${name}(?![A-Z0-9])`).test(source))).sort();
    expect(gone).toEqual([]);
  });

  it("keeps no setting in the exception list that the code does not have", () => {
    expect(Object.keys(settings).filter((name) => !sources.some((source) => new RegExp(`\\b${name}\\b`).test(source)))).toEqual([]);
  });
});
