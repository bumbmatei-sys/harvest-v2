import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { directAddAllowed } from "../../src/server/access";
import { syntheticInvitationSink } from "../../src/server/campaign-wizard-invitations";
import { syntheticMinistryPayments } from "../../src/server/ministry-payments/provider";
import { syntheticServingSink } from "../../src/server/serving";
import { demoSeedTarget } from "../../scripts/demo-ministry-gate";
import { qaPreviewDatabases, qaSeedDatabaseUrl } from "../../src/server/qa-database-allowlist";
import { readSyntheticConnections } from "../../src/server/webhooks/synthetic";
import { qaPreviewTokenBinding, qaSeedTarget, qaShortcutNodeAccess } from "../../src/server/qa-preview-gate";
import { assertQaSignInSafe, qaSignInMode, qaSignInSecrets } from "../../src/server/qa-sign-in-gate";
import { e2eDiagnosticsOn } from "../../src/server/e2e-diagnostics";
import { readWorkerSettings, type WorkerBindings } from "../../src/server/worker-settings";

// U01-02: the test sign-in routes and the fake-data seed scripts must be impossible to use with production settings. Each case below is a
// setup that would work on a developer's machine plus one thing that makes it production-like.
const local = "postgres://harvest_app:pw@127.0.0.1:5432/harvest_test_u01";
const productionLike = [
  { NODE_ENV: "production" }, { VERCEL_ENV: "production" }, { VERCEL_TARGET_ENV: "production" }, { HARVEST_ENV: "production" },
  { DATABASE_URL: "postgres://harvest_app:pw@db.production.example.com:5432/harvest" },
] as const;
const secrets = { QA_PREVIEW_TOKEN: "t".repeat(40), BETTER_AUTH_SECRET: "a".repeat(40), BETTER_AUTH_URL: "http://127.0.0.1:3100" };
const dev = { HARVEST_ENV: "test", NODE_ENV: "test", DATABASE_URL: local, HARVEST_DEMO_SEED: "1", HARVEST_DEMO_OWNER_EMAIL: "u01@example.test", ...secrets };

describe("seed scripts refuse a production-like configuration", () => {
  it("accept the local test database, so the refusals below are not vacuous", () => {
    expect(demoSeedTarget(dev).url).toBe(local);
    expect(qaSeedTarget(dev).url).toBe(local);
  });
  it.each(productionLike)("demo and preview seeds refuse %o", (change) => {
    expect(() => demoSeedTarget({ ...dev, ...change })).toThrow(/^(DEMO|QA)_SEED_/);
    expect(() => qaSeedTarget({ ...dev, ...change })).toThrow(/^QA_SEED_/);
  });
  // The QA seed accepts only the listed preview database, so its accepted base is that one (no connection is made).
  const preview = { ...dev, DATABASE_URL: `postgres://harvest_app:pw@${qaPreviewDatabases[0].directHost}/${qaPreviewDatabases[0].database}` };
  it("the QA seed accepts its listed preview database without a production marker", () => {
    expect(qaSeedDatabaseUrl(preview)).toBe(preview.DATABASE_URL);
  });
  it.each(productionLike)("the QA seed refuses %o", (change) => {
    expect(() => qaSeedDatabaseUrl({ ...preview, ...change })).toThrow("QA_SEED_INVALID_TARGET");
  });
});

describe("test sign-in refuses a production-like configuration", () => {
  const otp = { ...dev, HARVEST_QA_SIGN_IN: "local", QA_SIGN_IN_SECRET: "b".repeat(40), QA_SIGN_IN_HELPER_SECRET: "c".repeat(40) };
  it("works on the local test server, so the refusals below are not vacuous", () => {
    expect(qaShortcutNodeAccess(dev)).not.toBeNull();
    expect(qaSignInSecrets(otp)).not.toBeNull();
    expect(e2eDiagnosticsOn({ ...dev, HARVEST_E2E_MOCK_EMAIL: "1" })).toBe(true);
  });
  it.each(productionLike)("shortcut and test codes are closed under %o", (change) => {
    const env = { ...dev, ...change };
    expect(qaShortcutNodeAccess(env)).toBeNull();
    expect(qaSignInMode({ ...otp, ...change })).toBeNull();
    if (!("DATABASE_URL" in change)) expect(e2eDiagnosticsOn({ ...env, HARVEST_E2E_MOCK_EMAIL: "1" })).toBe(false);
  });
  it("refuses to serve sign-in at all when the test-code switch is set on a production build", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const env of [{ VERCEL_ENV: "production" }, { NODE_ENV: "production" }]) {
      expect(() => assertQaSignInSafe({ HARVEST_QA_SIGN_IN: "local", ...env })).toThrow("QA_SIGN_IN_MISCONFIGURED");
    }
  });
  it("the Worker refuses a preview token on production and any test-code binding on any stage", () => {
    expect(() => qaPreviewTokenBinding("production", { QA_PREVIEW_TOKEN: "t".repeat(40) }, [])).toThrow("QA_PREVIEW_TOKEN_REFUSED");
    const base = { HARVEST_ENV: "production", BETTER_AUTH_SECRET: "a".repeat(40), FILE_GRANT_SECRET: "f".repeat(40), EMAIL_FROM: "Harvest <no-reply@harvest-fixture.org>",
      RESEND_API_KEY: "re_synthetic", APP_DATABASE_NAME: "harvest", APP_HYPERDRIVE: { connectionString: "postgresql://harvest_app:pw@x.hyperdrive.local:5432/harvest" },
      FILES: { get() {}, put() {} }, BETTER_AUTH_URL: "https://app.harvest-fixture.org", HARVEST_PRODUCTION_ORIGIN: "https://app.harvest-fixture.org" } as unknown as WorkerBindings;
    for (const extra of [{ HARVEST_QA_SIGN_IN: "local" }, { QA_SIGN_IN_SECRET: "b".repeat(40) }, { QA_PREVIEW_TOKEN: "t".repeat(40) }]) {
      expect(() => readWorkerSettings({ ...base, ...extra })).toThrow("WORKER_CONFIGURATION_INVALID");
    }
  });
});

describe("synthetic webhooks", () => {
  const configured = { NODE_ENV: "test", HARVEST_SYNTHETIC_WEBHOOKS: JSON.stringify([{ id: "one", tenantId: "00000000-0000-4000-8000-000000000001", signingKey: "k".repeat(32) }]) };
  it("are read by a test server, so the refusals below are not vacuous", () => {
    expect(readSyntheticConnections(configured)).toHaveLength(1);
  });
  it.each([...productionLike.filter((change) => !("DATABASE_URL" in change)), { HARVEST_ENV: "staging" }])("are refused under %o", (change) => {
    expect(readSyntheticConnections({ ...configured, ...change })).toEqual([]);
  });
});

// The three other doors only a test server has: the local test mailbox, adding a member without an invitation, and pretend payments.
describe("test-only doors are shut on a production build", () => {
  const mail = { to: "someone@example.test", url: "http://127.0.0.1/x" };
  const box = async () => join(await mkdtemp(join(tmpdir(), "u01-box-")), "mail.jsonl");
  const written = (path: string) => readFile(path, "utf8").catch(() => null);
  afterEach(() => vi.unstubAllEnvs());

  it.each([["serving", syntheticServingSink], ["project team", syntheticInvitationSink]] as const)("the %s invitation test mailbox takes mail on a test server and nothing on a production build", async (kind, sink) => {
    const path = await box(), file = `${path}.${kind === "serving" ? "serving-invitations" : "campaign-invitations"}`;
    vi.stubEnv("HARVEST_E2E_MAILBOX", path);
    vi.stubEnv("NODE_ENV", "production");
    await sink(mail as never);
    expect(await written(file)).toBeNull();
    vi.stubEnv("NODE_ENV", "test");
    await sink(mail as never);
    expect(await written(file)).toContain(mail.to);
  });
  it("adding a member directly is allowed on a test server with a test mailbox only", () => {
    vi.stubEnv("HARVEST_E2E_MAILBOX", "/tmp/u01-box");
    vi.stubEnv("NODE_ENV", "test");
    expect(directAddAllowed()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(directAddAllowed()).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HARVEST_E2E_MAILBOX", "");
    expect(directAddAllowed()).toBe(false);
  });
  it("pretend payments need their switch and are off on a production or staging build", () => {
    vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "1");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HARVEST_ENV", "test");
    expect(syntheticMinistryPayments()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(syntheticMinistryPayments()).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HARVEST_ENV", "staging");
    expect(syntheticMinistryPayments()).toBe(false);
    vi.stubEnv("HARVEST_ENV", "production");
    expect(syntheticMinistryPayments()).toBe(false);
  });
});
