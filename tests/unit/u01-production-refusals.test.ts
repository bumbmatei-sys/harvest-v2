import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { demoSeedTarget } from "../../scripts/demo-ministry-gate";
import { qaSeedDatabaseUrl } from "../../src/server/qa-database-allowlist";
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
  it.each(productionLike)("the QA seed refuses %o", (change) => {
    expect(() => qaSeedDatabaseUrl({ ...dev, ...change })).toThrow("QA_SEED_INVALID_TARGET");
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
