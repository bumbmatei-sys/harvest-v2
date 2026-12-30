import { describe, expect, it, vi } from "vitest";
import { resolveProductionSecrets } from "../../src/worker/production-secrets";

const auth = "a".repeat(64), grant = "b".repeat(64);
const fixture = () => ({
  HARVEST_ENV: "production",
  PRODUCTION_AUTH_SECRET_STORE: { get: vi.fn(async () => auth) },
  PRODUCTION_FILE_GRANT_SECRET_STORE: { get: vi.fn(async () => grant) },
  PRODUCTION_RESEND_KEY_STORE: { get: vi.fn(async () => "fixture-token") },
});

describe("production Secrets Store bindings", () => {
  it("resolves all three without mutating or retaining store handles in the request environment", async () => {
    const env = fixture();
    const resolved = await resolveProductionSecrets(env);
    expect(resolved).toEqual({ HARVEST_ENV: "production", BETTER_AUTH_SECRET: auth, FILE_GRANT_SECRET: grant, RESEND_API_KEY: "fixture-token" });
    expect(env).not.toHaveProperty("BETTER_AUTH_SECRET");
    await resolveProductionSecrets(env);
    expect(env.PRODUCTION_AUTH_SECRET_STORE.get).toHaveBeenCalledTimes(2);
  });
  it("leaves existing staging, local and plain-secret configurations unchanged", async () => {
    for (const stage of ["staging", "local", "preview", "production"]) {
      const env = { HARVEST_ENV: stage, BETTER_AUTH_SECRET: auth, FILE_GRANT_SECRET: grant, RESEND_API_KEY: "fixture-token" };
      expect(await resolveProductionSecrets(env)).toBe(env);
    }
  });
  it("fails closed for non-production, incomplete or mixed binding configurations", async () => {
    for (const env of [
      { ...fixture(), HARVEST_ENV: "staging" },
      { ...fixture(), PRODUCTION_RESEND_KEY_STORE: undefined },
      { ...fixture(), BETTER_AUTH_SECRET: auth },
    ]) await expect(resolveProductionSecrets(env)).rejects.toThrow("WORKER_CONFIGURATION_INVALID");
  });
  it("rejects malformed, equal or unavailable values without provider text or fallback", async () => {
    for (const env of [
      { ...fixture(), PRODUCTION_FILE_GRANT_SECRET_STORE: { get: async () => auth } },
      { ...fixture(), PRODUCTION_AUTH_SECRET_STORE: { get: async () => "short" } },
      { ...fixture(), PRODUCTION_RESEND_KEY_STORE: { get: async () => "" } },
      { ...fixture(), PRODUCTION_RESEND_KEY_STORE: { get: async () => { throw new Error("private provider details"); } } },
    ]) await expect(resolveProductionSecrets(env)).rejects.toThrow(/^WORKER_CONFIGURATION_INVALID$/);
  });
});
