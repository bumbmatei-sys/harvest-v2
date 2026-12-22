import { describe, expect, it } from "vitest";
import neon from "../../docs/setup/neon-project.json";
import { assertPreviewEnvironment, assertPreviewTarget } from "../../scripts/import-bible";

const url = (host: string) => `postgresql://owner:secret@${host}/harvest?sslmode=require`;
const env = (HARVEST_ENV?: string, extra: Record<string, string> = {}) => ({ ...(HARVEST_ENV === undefined ? {} : { HARVEST_ENV }), ...extra });
const pooled = (host: string) => host.replace(".", "-pooler.");

describe("publishing a preview Bible edition", () => {
  it.each(["test", "local", "preview", "staging"])("allows the %s environment", (name) => expect(() => assertPreviewEnvironment(env(name))).not.toThrow());

  it.each([undefined, "", "prod", "production", "Staging", "live"])("refuses the environment %j", (name) =>
    expect(() => assertPreviewEnvironment(env(name))).toThrow("HARVEST_ENV"));

  it.each(["NODE_ENV", "VERCEL_ENV", "VERCEL_TARGET_ENV"])("refuses when %s says production", (key) =>
    expect(() => assertPreviewEnvironment(env("staging", { [key]: "production" }))).toThrow("production"));

  it("allows a database on this machine", () => {
    for (const host of ["127.0.0.1:5432", "localhost:5432", "[::1]:5432"]) expect(() => assertPreviewTarget(url(host), env("test"))).not.toThrow();
  });

  it("allows a hosted database only at the address recorded for that environment, pooled or not", () => {
    for (const [name, host] of [["staging", neon.stagingEndpointHost], ["preview", neon.previewEndpointHost], ["local", neon.devEndpointHost]] as const) {
      expect(() => assertPreviewTarget(url(host), env(name))).not.toThrow();
      expect(() => assertPreviewTarget(url(pooled(host)), env(name))).not.toThrow();
    }
    for (const [name, host] of [["staging", "ep-unknown-host.eu-central-1.aws.neon.tech"], ["staging", neon.previewEndpointHost], ["preview", neon.stagingEndpointHost],
      ["test", neon.stagingEndpointHost], ["staging", neon.devEndpointHost], ["staging", `${neon.stagingEndpointHost}.example.com`]] as const) {
      expect(() => assertPreviewTarget(url(host), env(name)), `${name} ${host}`).toThrow("recorded");
    }
    expect(() => assertPreviewTarget("not a url", env("staging"))).toThrow();
    expect(() => assertPreviewTarget(url(neon.stagingEndpointHost), env(undefined))).toThrow("HARVEST_ENV");
  });
});
