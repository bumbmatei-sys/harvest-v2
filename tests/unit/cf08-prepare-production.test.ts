import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledConfig, PLACEMENT_REGION, productionConfig } from "../../scripts/cf-prepare-production";

const committedProduction = JSON.parse(readFileSync("cloudflare/production.json", "utf8"));
const committedStaging = JSON.parse(readFileSync("cloudflare/staging.json", "utf8"));
const filled = {
  ...committedProduction,
  CF08_PRODUCTION_ORIGIN: "https://app.harvest-fixture.org",
  CF08_PRODUCTION_HYPERDRIVE_ID: "0123456789abcdef0123456789abcdef",
  CF08_PRODUCTION_EMAIL_FROM: "Harvest <no-reply@harvest-fixture.org>",
  CF08_PRODUCTION_MARKETING_ORIGIN: "",
};
const staging = { ...committedStaging, CF07_PRODUCTION_ORIGIN: filled.CF08_PRODUCTION_ORIGIN, CF07_PRODUCTION_HYPERDRIVE_ID: filled.CF08_PRODUCTION_HYPERDRIVE_ID };

describe("CF-08 production config", () => {
  it("refuses explicit placeholders even after production settings are prepared", () => {
    // Keep fail-closed checks explicit; the committed sender is now a verified address.
    expect(() => productionConfig({ ...committedProduction, CF08_PRODUCTION_ORIGIN: "https://production.example.invalid" }, committedStaging)).toThrow(/CF08_PRODUCTION_ORIGIN/);
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_HYPERDRIVE_ID: "00000000000000000000000000000000" }, staging)).toThrow(/HYPERDRIVE/);
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_EMAIL_FROM: "Harvest <no-reply@production.example.invalid>" }, staging)).toThrow(/EMAIL_FROM/);
  });

  it("prepares the verified production sender, restricted Cloudflare binding and manual Resend fallback", () => {
    const primary = productionConfig(committedProduction, committedStaging);
    expect(primary.vars).toMatchObject({ EMAIL_PROVIDER: "cloudflare", EMAIL_FROM: "Harvest <noreply@mail.theharvest.io>", EMAIL_REPLY_TO: "hello@theharvest.io" });
    expect(primary.send_email).toEqual([{ name: "SEND_EMAIL", allowed_sender_addresses: ["noreply@mail.theharvest.io"] }]);
    const backup = productionConfig({ ...committedProduction, CF08_PRODUCTION_EMAIL_PROVIDER: "resend" }, committedStaging);
    expect(backup.vars).toMatchObject({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "Harvest <noreply@mail.theharvest.io>", EMAIL_REPLY_TO: "hello@theharvest.io" });
    expect(backup).not.toHaveProperty("send_email");
    expect(primary.secrets_store_secrets).toEqual([
      { binding: "PRODUCTION_AUTH_SECRET_STORE", store_id: committedProduction.CF08_PRODUCTION_SECRETS_STORE_ID, secret_name: "HARVEST_PRODUCTION_BETTER_AUTH_SECRET" },
      { binding: "PRODUCTION_FILE_GRANT_SECRET_STORE", store_id: committedProduction.CF08_PRODUCTION_SECRETS_STORE_ID, secret_name: "HARVEST_PRODUCTION_FILE_GRANT_SECRET" },
      { binding: "PRODUCTION_RESEND_KEY_STORE", store_id: committedProduction.CF08_PRODUCTION_SECRETS_STORE_ID, secret_name: "RESEND_API_KEY" },
    ]);
    expect(bundledConfig(primary).secrets_store_secrets).toEqual(primary.secrets_store_secrets);
    expect(backup.secrets_store_secrets).toEqual(primary.secrets_store_secrets);
    expect(() => productionConfig({ ...committedProduction, CF08_PRODUCTION_SECRETS_STORE_ID: "0".repeat(32) }, committedStaging)).toThrow(/SECRETS_STORE_ID/);
    expect(primary).not.toHaveProperty("routes");
    expect(primary.workers_dev).toBe(false);
  });

  it("refuses staging resources, workers.dev and test hosts", () => {
    for (const origin of [committedStaging.CF07_STAGING_ORIGIN, "https://harvest.bumbmatei-bee.workers.dev", "https://app.example.com", "https://x.test", "http://app.harvest-fixture.org", "https://app.harvest-fixture.org/path"]) {
      expect(() => productionConfig({ ...filled, CF08_PRODUCTION_ORIGIN: origin }, { ...staging, CF07_PRODUCTION_ORIGIN: origin })).toThrow();
    }
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_HYPERDRIVE_ID: committedStaging.CF07_STAGING_HYPERDRIVE_ID }, { ...staging, CF07_PRODUCTION_HYPERDRIVE_ID: committedStaging.CF07_STAGING_HYPERDRIVE_ID })).toThrow();
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_BUCKET: committedStaging.CF07_STAGING_BUCKET }, staging)).toThrow(/bucket/);
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_WORKER: committedStaging.CF07_STAGING_WORKER }, staging)).toThrow(/name/);
  });

  it("requires staging.json to guard against the same production resources", () => {
    expect(() => productionConfig(filled, committedStaging)).toThrow(/staging\.json/);
  });

  it("refuses the test-only People features default in production settings", () => {
    for (const key of ["HARVEST_PEOPLE_FEATURES", "CF08_PRODUCTION_PEOPLE_FEATURES"]) expect(() => productionConfig({ ...filled, [key]: "all" }, staging)).toThrow(/PEOPLE_FEATURES/);
    expect(productionConfig(filled, staging).vars).not.toHaveProperty("HARVEST_PEOPLE_FEATURES");
  });

  it("builds a production-only config", () => {
    const config = productionConfig(filled, staging);
    expect(config.vars).toMatchObject({ HARVEST_ENV: "production", BETTER_AUTH_URL: filled.CF08_PRODUCTION_ORIGIN, HARVEST_PRODUCTION_ORIGIN: filled.CF08_PRODUCTION_ORIGIN });
    expect(config).toMatchObject({
      workers_dev: false,
      preview_urls: false,
      placement: { region: PLACEMENT_REGION },
      upload_source_maps: false,
      observability: { enabled: true, logs: { enabled: true, invocation_logs: false } },
    });
    expect(config).not.toHaveProperty("services");
    expect(config).not.toHaveProperty("routes");
    expect(config.alias).toEqual({ "server-only": "./server-only.mjs" });
    expect(JSON.stringify(config)).not.toMatch(/staging|mailbox|example\.invalid/);
    const bundled = bundledConfig(config);
    expect(bundled).toMatchObject({ main: "app-worker.js", no_bundle: true, assets: { directory: "./assets" } });
    // The OpenNext server handler stays a separate module in both, so startup does not parse it (error 10021).
    const split = { find_additional_modules: true, rules: [{ type: "ESModule", globs: ["**/server.mjs"] }] };
    expect(config).toMatchObject({ main: "worker/app-worker.mjs", ...split });
    expect(bundled).toMatchObject(split);
    expect(bundled).not.toHaveProperty("alias");
  });

  it("accepts the committed site addresses once the production resources are filled", () => {
    const hyperdrive = filled.CF08_PRODUCTION_HYPERDRIVE_ID;
    const config = productionConfig({ ...committedProduction, CF08_PRODUCTION_HYPERDRIVE_ID: hyperdrive, CF08_PRODUCTION_EMAIL_FROM: filled.CF08_PRODUCTION_EMAIL_FROM },
      { ...committedStaging, CF07_PRODUCTION_HYPERDRIVE_ID: hyperdrive });
    expect(config.vars).toMatchObject({ BETTER_AUTH_URL: committedProduction.CF08_PRODUCTION_ORIGIN, HARVEST_PRODUCTION_ORIGIN: committedProduction.CF08_PRODUCTION_ORIGIN,
      MARKETING_ORIGIN: committedProduction.CF08_PRODUCTION_MARKETING_ORIGIN });
    expect(config.vars).not.toHaveProperty("AUTH_COOKIE_DOMAIN");
    expect(committedStaging.CF07_PRODUCTION_ORIGIN).toBe(committedProduction.CF08_PRODUCTION_ORIGIN);
  });

  it("leaves the optional address settings out until they are filled, then passes them through checked", () => {
    const vars = productionConfig(filled, staging).vars as Record<string, string>;
    for (const name of ["MARKETING_ORIGIN", "LEGACY_ORIGINS", "AUTH_COOKIE_DOMAIN"]) expect(vars).not.toHaveProperty(name);
    const moved = productionConfig({
      ...filled, CF08_PRODUCTION_MARKETING_ORIGIN: "https://harvest-fixture.org",
      CF08_PRODUCTION_LEGACY_ORIGINS: "https://app.old-fixture.org", CF08_PRODUCTION_AUTH_COOKIE_DOMAIN: "harvest-fixture.org",
    }, staging);
    expect(moved.vars).toMatchObject({
      BETTER_AUTH_URL: filled.CF08_PRODUCTION_ORIGIN, MARKETING_ORIGIN: "https://harvest-fixture.org",
      LEGACY_ORIGINS: "https://app.old-fixture.org", AUTH_COOKIE_DOMAIN: "harvest-fixture.org",
    });
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_AUTH_COOKIE_DOMAIN: "old-fixture.org" }, staging)).toThrow("SITE_ADDRESS_SETTINGS_INVALID");
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_LEGACY_ORIGINS: filled.CF08_PRODUCTION_ORIGIN }, staging)).toThrow("SITE_ADDRESS_SETTINGS_INVALID");
  });

  it("refuses placeholder, test and staging hosts in the optional address settings", () => {
    for (const bad of [
      { CF08_PRODUCTION_MARKETING_ORIGIN: "http://localhost" }, { CF08_PRODUCTION_MARKETING_ORIGIN: "https://www.example.invalid" },
      { CF08_PRODUCTION_LEGACY_ORIGINS: "https://app.old-fixture.org,https://old.bumbmatei-bee.workers.dev" },
      { CF08_PRODUCTION_LEGACY_ORIGINS: "https://staging.old-fixture.org" },
      { CF08_PRODUCTION_MARKETING_ORIGIN: "http://127.0.0.1" }, { CF08_PRODUCTION_LEGACY_ORIGINS: "http://[::1]" },
      { CF08_PRODUCTION_LEGACY_ORIGINS: "https://203.0.113.5" },
    ]) expect(() => productionConfig({ ...filled, ...bad }, staging)).toThrow();
    const stagingOnSameName = { ...staging, CF07_STAGING_ORIGIN: "https://preview.harvest-fixture.org" };
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_AUTH_COOKIE_DOMAIN: "harvest-fixture.org" }, stagingOnSameName)).toThrow("SITE_ADDRESS_SETTINGS_REFUSED");
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_LEGACY_ORIGINS: stagingOnSameName.CF07_STAGING_ORIGIN }, stagingOnSameName)).toThrow("SITE_ADDRESS_SETTINGS_REFUSED");
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_MARKETING_ORIGIN: stagingOnSameName.CF07_STAGING_ORIGIN }, stagingOnSameName)).toThrow("SITE_ADDRESS_SETTINGS_REFUSED");
    expect(productionConfig({ ...filled, CF08_PRODUCTION_AUTH_COOKIE_DOMAIN: "app.harvest-fixture.org" }, stagingOnSameName).vars)
      .toMatchObject({ AUTH_COOKIE_DOMAIN: "app.harvest-fixture.org" });
  });
});
