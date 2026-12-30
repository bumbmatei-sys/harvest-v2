import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cloudflareSender, emailSender, mailConfigFromEnvironment, maskAddress, parseEmailAllowlist, parseSender, readEmailProvider,
  resendSender, sendSignInCode, signInRoute, type SendEmailBinding, type StagingRealSignInMail,
} from "../../src/server/email";
import { readWorkerSettings, type WorkerBindings } from "../../src/server/worker-settings";
import { bundledConfig, productionConfig } from "../../scripts/cf-prepare-production";

// No real email: the Resend module is replaced and the Cloudflare binding is a fake.
const resend = vi.hoisted(() => ({ send: vi.fn(), keys: [] as string[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: resend.send }; constructor(key: string) { resend.keys.push(key); } } }));

const to = "reader@example.test";
const fakeBinding = (result: () => Promise<{ messageId: string }> = async () => ({ messageId: "fake" })) =>
  ({ send: vi.fn<SendEmailBinding["send"]>(result) }) satisfies SendEmailBinding;
let logs: ReturnType<typeof vi.spyOn>;
const logged = () => JSON.stringify([...logs.mock.calls, ...vi.mocked(console.warn).mock.calls, ...vi.mocked(console.log).mock.calls]);

beforeEach(() => {
  resend.send.mockReset(); resend.send.mockResolvedValue({ data: { id: "fake" }, error: null }); resend.keys.length = 0;
  logs = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("EMAIL_PROVIDER", () => {
  it("defaults to Resend and accepts only the two providers", () => {
    expect(readEmailProvider(undefined)).toBe("resend");
    expect(readEmailProvider("")).toBe("resend");
    expect(readEmailProvider("resend")).toBe("resend");
    expect(readEmailProvider("cloudflare")).toBe("cloudflare");
    for (const value of ["Cloudflare", "ses", "both"]) expect(() => readEmailProvider(value)).toThrow("EMAIL_PROVIDER_INVALID");
  });
  it("picks the adapter the setting names", () => {
    expect(emailSender({ apiKey: "k", from: "Harvest <noreply@example.test>" }).provider).toBe("resend");
    expect(emailSender({ provider: "resend", apiKey: "k", from: "noreply@example.test" }).provider).toBe("resend");
    expect(emailSender({ provider: "cloudflare", binding: fakeBinding(), from: "noreply@example.test" }).provider).toBe("cloudflare");
  });
  it("reads the sender from the one EMAIL_FROM setting", () => {
    expect(parseSender("Harvest <noreply@example.test>")).toEqual({ name: "Harvest", email: "noreply@example.test" });
    expect(parseSender("noreply@example.test")).toEqual({ name: "", email: "noreply@example.test" });
    for (const value of ["", "Harvest", "a@b", "x <y>", "a@example.test\r\nBcc: b@example.test"]) expect(() => parseSender(value)).toThrow("EMAIL_FROM_INVALID");
  });
  it("outside a Worker only Resend is available", () => {
    const env = { RESEND_API_KEY: "k", EMAIL_FROM: "noreply@example.test" };
    expect(mailConfigFromEnvironment(env)).toEqual({ provider: "resend", apiKey: "k", from: "noreply@example.test" });
    expect(() => mailConfigFromEnvironment({ ...env, EMAIL_PROVIDER: "cloudflare" })).toThrow("EMAIL_CONFIGURATION_INVALID");
  });
});

describe("Resend adapter", () => {
  it("sends from and replies to EMAIL_FROM, passing idempotency and abort through", async () => {
    const signal = new AbortController().signal;
    await resendSender({ apiKey: "re_fake", from: "Harvest <noreply@example.test>" })
      .send({ to, subject: "S", text: "T", idempotencyKey: "key-1", signal });
    expect(resend.keys).toEqual(["re_fake"]);
    expect(resend.send).toHaveBeenCalledWith({ from: "Harvest <noreply@example.test>", replyTo: "noreply@example.test", to, subject: "S", text: "T" },
      { idempotencyKey: "key-1", signal });
  });
  it("fails closed without logging the address or body", async () => {
    resend.send.mockResolvedValueOnce({ data: null, error: { message: `rejected ${to}` } });
    const sender = resendSender({ apiKey: "re_fake", from: "noreply@example.test" });
    await expect(sender.send({ to, subject: "S", text: "secret body" })).rejects.toThrow("EMAIL_DELIVERY_FAILED");
    resend.send.mockRejectedValueOnce(new Error(`network ${to}`));
    await expect(sender.send({ to, subject: "S", text: "secret body" })).rejects.toThrow("EMAIL_DELIVERY_FAILED");
    expect(logged()).toContain("email_delivery_failed");
    expect(logged()).not.toMatch(/reader|@|secret body/);
  });
});

describe("Cloudflare adapter", () => {
  it("sends through the binding with the display name and Reply-To from EMAIL_FROM", async () => {
    const binding = fakeBinding();
    await cloudflareSender({ binding, from: "Harvest <noreply@example.test>" }).send({ to, subject: "S", text: "T", idempotencyKey: "ignored" });
    expect(binding.send).toHaveBeenCalledWith({ from: { name: "Harvest", email: "noreply@example.test" }, replyTo: "noreply@example.test", to, subject: "S", text: "T" });
    await cloudflareSender({ binding, from: "noreply@example.test" }).send({ to, subject: "S", text: "T" });
    expect(binding.send.mock.lastCall?.[0].from).toBe("noreply@example.test");
    expect(resend.send).not.toHaveBeenCalled();
  });
  it("fails closed without logging the address or body, and never sends after an abort", async () => {
    const binding = fakeBinding(async () => { throw new Error(`E_SENDER_NOT_VERIFIED ${to}`); });
    const sender = cloudflareSender({ binding, from: "noreply@example.test" });
    await expect(sender.send({ to, subject: "S", text: "secret body" })).rejects.toThrow("EMAIL_DELIVERY_FAILED");
    const aborted = new AbortController(); aborted.abort();
    await expect(sender.send({ to, subject: "S", text: "T", signal: aborted.signal })).rejects.toThrow("EMAIL_DELIVERY_FAILED");
    expect(binding.send).toHaveBeenCalledTimes(1);
    expect(logged()).not.toMatch(/reader|@|secret body/);
  });
  it("refuses a missing binding", () => {
    expect(() => cloudflareSender({ binding: undefined as never, from: "noreply@example.test" })).toThrow("EMAIL_CONFIGURATION_INVALID");
  });
});

describe("sign-in code", () => {
  it("goes through the chosen adapter and never logs the code or address", async () => {
    const binding = fakeBinding();
    await sendSignInCode(to, "482913", "en", { provider: "cloudflare", binding, from: "Harvest <noreply@example.test>" });
    expect(binding.send).toHaveBeenCalledTimes(1);
    expect(binding.send.mock.lastCall?.[0]).toMatchObject({ to, text: expect.stringContaining("482913") });
    expect(resend.send).not.toHaveBeenCalled();

    await sendSignInCode(to, "482914", "en", { provider: "resend", apiKey: "re_fake", from: "noreply@example.test" });
    expect(resend.send.mock.lastCall?.[0]).toMatchObject({ to, text: expect.stringContaining("482914") });
    expect(binding.send).toHaveBeenCalledTimes(1);

    binding.send.mockRejectedValueOnce(new Error(`bounced ${to} 482915`));
    await expect(sendSignInCode(to, "482915", "en", { provider: "cloudflare", binding, from: "noreply@example.test" })).rejects.toThrow();
    expect(logged()).not.toMatch(/48291|reader|@/);
  });
});

describe("staging real sign-in codes", () => {
  // Synthetic addresses only: the allowlisted one stands in for the founder's mailbox, which is never committed.
  const allowed = "owner@harvest-fixture.org", synthetic = "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b@example.invalid";
  const mailbox = { provider: "resend" as const, apiKey: "re_fake", from: "fixture@example.invalid" };
  const staging = (binding = fakeBinding()): StagingRealSignInMail & { mail: { binding: ReturnType<typeof fakeBinding> } } =>
    ({ allowlist: [allowed], mail: { provider: "cloudflare", binding, from: "Harvest Staging <noreply@harvest-fixture.org>" } });

  it("routes synthetic to the mailbox, the allowlisted address to the real sender, and refuses anyone else", () => {
    const real = staging();
    expect(signInRoute(synthetic, real)).toBe("configured");
    expect(signInRoute(allowed, real)).toBe("real");
    expect(signInRoute(" Owner@Harvest-Fixture.org ", real)).toBe("real");
    expect(signInRoute("someone@harvest-fixture.org", real)).toBe("refused");
    expect(signInRoute("owner@harvest-fixture.org.evil.test", real)).toBe("refused");
    // Without the setting (production, local, staging with the secret cleared) nothing changes.
    for (const to of [synthetic, allowed, "someone@harvest-fixture.org"]) {
      expect(signInRoute(to, null)).toBe("configured");
      expect(signInRoute(to, undefined)).toBe("configured");
    }
  });

  it("sends the allowlisted code through the binding only, and logs a masked address, never the code", async () => {
    const real = staging();
    await sendSignInCode(allowed, "482913", "en", mailbox, real);
    expect(real.mail.binding.send).toHaveBeenCalledTimes(1);
    expect(real.mail.binding.send.mock.lastCall?.[0]).toMatchObject({ to: allowed, from: { name: "Harvest Staging", email: "noreply@harvest-fixture.org" }, text: expect.stringContaining("482913") });
    expect(resend.send).not.toHaveBeenCalled();
    expect(logged()).toContain("staging_real_sign_in_email_sent");
    expect(logged()).toContain("o***@h***.org");
    expect(logged()).not.toMatch(/482913|owner@|harvest-fixture/);
  });

  it("keeps synthetic users on the mailbox and refuses other addresses without sending anything", async () => {
    const real = staging();
    await sendSignInCode(synthetic, "482914", "en", mailbox, real);
    expect(resend.send.mock.lastCall?.[0]).toMatchObject({ to: synthetic, from: "fixture@example.invalid" });
    await expect(sendSignInCode("someone@harvest-fixture.org", "482915", "en", mailbox, real)).rejects.toThrow();
    expect(real.mail.binding.send).not.toHaveBeenCalled();
    expect(resend.send).toHaveBeenCalledTimes(1);
    expect(logged()).toContain("staging_sign_in_email_refused");
    expect(logged()).not.toMatch(/48291|someone|harvest-fixture/);
  });

  it("fails closed when the real send is rejected, without logging the address", async () => {
    const real = staging(fakeBinding(async () => { throw new Error(`rejected ${allowed}`); }));
    await expect(sendSignInCode(allowed, "482916", "en", mailbox, real)).rejects.toThrow();
    expect(logged()).not.toMatch(/482916|owner@|harvest-fixture/);
  });

  it("parses the allowlist and masks addresses", () => {
    expect(parseEmailAllowlist(" A@Example.org, b@example.org  a@example.org ")).toEqual(["a@example.org", "b@example.org"]);
    expect(parseEmailAllowlist("")).toEqual([]);
    expect(() => parseEmailAllowlist("a@example.org, not-an-address")).toThrow("EMAIL_ALLOWLIST_INVALID");
    expect(maskAddress("someone@mail.example.org")).toBe("s***@m***.org");
    expect(maskAddress("broken")).toBe("***");
  });
});

describe("Worker settings", () => {
  const secret = () => randomBytes(40).toString("hex");
  const production = (): WorkerBindings => ({
    HARVEST_ENV: "production", HARVEST_PRODUCTION_ORIGIN: "https://production.example.invalid", BETTER_AUTH_URL: "https://production.example.invalid",
    APP_DATABASE_NAME: "production_fixture", APP_HYPERDRIVE: { connectionString: "postgres://harvest_app@127.0.0.1/production_fixture" },
    BETTER_AUTH_SECRET: secret(), FILE_GRANT_SECRET: secret(), RESEND_API_KEY: secret(), EMAIL_FROM: "Harvest <noreply@example.test>",
    FILES: { get: vi.fn(), put: vi.fn() } as never, SEND_EMAIL: fakeBinding(),
  });
  it("production stays on Resend, even with the binding bound, unless EMAIL_PROVIDER switches it on", () => {
    expect(readWorkerSettings(production()).mail.provider).toBe("resend");
    expect(readWorkerSettings({ ...production(), EMAIL_PROVIDER: "resend" }).mail.provider).toBe("resend");
    const switched = readWorkerSettings({ ...production(), EMAIL_PROVIDER: "cloudflare" }).mail;
    expect(switched.provider).toBe("cloudflare");
  });
  const staging = (): WorkerBindings => ({ ...production(), HARVEST_ENV: "staging", BETTER_AUTH_URL: "https://staging.example.invalid",
    STAGING_REAL_EMAIL_FROM: "Harvest Staging <noreply@harvest-fixture.org>" });
  it("enables real sign-in codes on staging only, and only for the sign-in path", () => {
    expect(readWorkerSettings(staging()).stagingRealSignInMail).toBeNull();
    const settings = readWorkerSettings({ ...staging(), STAGING_REAL_EMAIL_ALLOWLIST: "Owner@Harvest-Fixture.org" });
    expect(settings.stagingRealSignInMail?.allowlist).toEqual(["owner@harvest-fixture.org"]);
    expect(settings.stagingRealSignInMail?.mail).toMatchObject({ provider: "cloudflare", from: "Harvest Staging <noreply@harvest-fixture.org>" });
    // Every other email kind uses settings.mail, which stays on the configured (mailbox) sender.
    expect(settings.mail.provider).toBe("resend");
    // Production (and every non-staging stage) ignores the secret entirely.
    for (const stage of ["production", "preview"]) {
      const result = readWorkerSettings({ ...production(), HARVEST_ENV: stage, BETTER_AUTH_URL: `https://${stage}.example.invalid`,
        ...(stage === "production" && { BETTER_AUTH_URL: "https://production.example.invalid" }),
        STAGING_REAL_EMAIL_ALLOWLIST: "owner@harvest-fixture.org", STAGING_REAL_EMAIL_FROM: "noreply@harvest-fixture.org" });
      expect(result.stagingRealSignInMail, stage).toBeNull();
      expect(result.mail.provider, stage).toBe("resend");
    }
  });
  it("refuses an incomplete staging real-email setting", () => {
    for (const patch of [{ SEND_EMAIL: undefined }, { STAGING_REAL_EMAIL_FROM: "" }, { STAGING_REAL_EMAIL_FROM: "fixture@example.invalid" },
      { STAGING_REAL_EMAIL_ALLOWLIST: "not-an-address" }, { STAGING_REAL_EMAIL_ALLOWLIST: "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b@example.invalid" }]) {
      expect(() => readWorkerSettings({ ...staging(), STAGING_REAL_EMAIL_ALLOWLIST: "owner@harvest-fixture.org", ...patch }), JSON.stringify(patch)).toThrow("WORKER_CONFIGURATION_INVALID");
    }
  });
  it("refuses an unknown provider, a missing binding, a bad sender and a missing backup key", () => {
    for (const patch of [{ EMAIL_PROVIDER: "ses" }, { EMAIL_PROVIDER: "cloudflare", SEND_EMAIL: undefined }, { EMAIL_FROM: "Harvest" },
      { EMAIL_PROVIDER: "cloudflare", RESEND_API_KEY: "" }]) {
      expect(() => readWorkerSettings({ ...production(), ...patch }), JSON.stringify(patch)).toThrow("WORKER_CONFIGURATION_INVALID");
    }
  });
});

describe("production Wrangler config", () => {
  const committedProduction = JSON.parse(readFileSync("cloudflare/production.json", "utf8"));
  const committedStaging = JSON.parse(readFileSync("cloudflare/staging.json", "utf8"));
  const origin = "https://app.harvest-fixture.org", hyperdrive = "0123456789abcdef0123456789abcdef";
  const filled = { ...committedProduction, CF08_PRODUCTION_ORIGIN: origin, CF08_PRODUCTION_HYPERDRIVE_ID: hyperdrive,
    CF08_PRODUCTION_EMAIL_FROM: "Harvest <noreply@harvest-fixture.org>" };
  const staging = { ...committedStaging, CF07_PRODUCTION_ORIGIN: origin, CF07_PRODUCTION_HYPERDRIVE_ID: hyperdrive };
  it("uses the prepared Cloudflare primary, manual Resend fallback and restricted sender binding", () => {
    expect(committedProduction.CF08_PRODUCTION_EMAIL_PROVIDER).toBe("cloudflare");
    const config = productionConfig({ ...filled, CF08_PRODUCTION_EMAIL_PROVIDER: "resend" }, staging);
    expect(config.vars.EMAIL_PROVIDER).toBe("resend");
    expect(config).not.toHaveProperty("send_email");
    const switched = productionConfig({ ...filled, CF08_PRODUCTION_EMAIL_PROVIDER: "cloudflare" }, staging);
    expect(switched.send_email).toEqual([{ name: "SEND_EMAIL", allowed_sender_addresses: ["noreply@harvest-fixture.org"] }]);
    expect(bundledConfig(switched).send_email).toEqual(switched.send_email);
    const unset = { ...filled }; delete unset.CF08_PRODUCTION_EMAIL_PROVIDER;
    expect(productionConfig(unset, staging).vars.EMAIL_PROVIDER).toBe("resend");
    expect(productionConfig({ ...filled, CF08_PRODUCTION_EMAIL_PROVIDER: "cloudflare" }, staging).vars.EMAIL_PROVIDER).toBe("cloudflare");
    expect(() => productionConfig({ ...filled, CF08_PRODUCTION_EMAIL_PROVIDER: "ses" }, staging)).toThrow(/EMAIL_PROVIDER/);
  });
});

describe("staging Wrangler config", () => {
  // Runs the real preparation script in a scratch directory with synthetic IDs; it only writes a local JSON file.
  function prepare(extra: Record<string, string>) {
    const directory = mkdtempSync(join(tmpdir(), "harvest-staging-config-"));
    try {
      mkdirSync(join(directory, "cloudflare"));
      const env: NodeJS.ProcessEnv = { ...process.env, CF07_PREPARE_STAGING: "1", CF07_DEPLOY_JOB: "1",
        CF07_STAGING_WORKER: "harvest-staging-fixture", CF07_STAGING_ORIGIN: "https://staging.harvest-fixture.org",
        CF07_PRODUCTION_ORIGIN: "https://app.harvest-fixture.org", CF07_STAGING_HYPERDRIVE_ID: "a".repeat(32),
        CF07_PRODUCTION_HYPERDRIVE_ID: "b".repeat(32), CF07_STAGING_DATABASE: "harvest", CF07_STAGING_BUCKET: "harvest-staging-fixture",
        CF07_STAGING_MAILBOX_SERVICE: "harvest-staging-mailbox-fixture", ...extra };
      for (const key of ["CF07_STAGING_MARKETING_ORIGIN", "CF07_STAGING_LEGACY_ORIGINS", "CF07_STAGING_AUTH_COOKIE_DOMAIN"]) delete env[key];
      const run = spawnSync(process.execPath, ["--import", pathToFileURL(resolve("node_modules/tsx/dist/loader.mjs")).href, resolve("tests/cf07/prepare-staging.ts")], { cwd: directory, env, encoding: "utf8" });
      if (run.status !== 0) return { error: run.stderr };
      return { config: JSON.parse(readFileSync(join(directory, "cloudflare/wrangler.staging.json"), "utf8")) };
    } finally { rmSync(directory, { recursive: true, force: true }); }
  }
  it("has no email binding on Resend and declares it for the one sender once switched", () => {
    const resendConfig = prepare({ CF07_STAGING_EMAIL_PROVIDER: "resend", CF07_STAGING_EMAIL_FROM: "" }).config;
    expect(resendConfig.vars).toMatchObject({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "fixture@example.invalid" });
    expect(resendConfig).not.toHaveProperty("send_email");
    const switched = prepare({ CF07_STAGING_EMAIL_PROVIDER: "cloudflare", CF07_STAGING_EMAIL_FROM: "Harvest <noreply@harvest-fixture.org>" }).config;
    expect(switched.vars.EMAIL_PROVIDER).toBe("cloudflare");
    expect(switched.send_email).toEqual([{ name: "SEND_EMAIL", allowed_sender_addresses: ["noreply@harvest-fixture.org"] }]);
    expect(prepare({ CF07_STAGING_EMAIL_PROVIDER: "cloudflare", CF07_STAGING_EMAIL_FROM: "" }).error).toMatch(/CF07_STAGING_EMAIL_FROM/);
  }, 30_000);
  it("binds the street map's bucket only once a map file is named", () => {
    const bucket = { CF07_STAGING_MAP_BUCKET: "harvest-staging-map-fixture" };
    const names = (extra: Record<string, string>) => prepare(extra).config.r2_buckets.map((entry: { binding: string }) => entry.binding);
    expect(names({ ...bucket, CF07_STAGING_MAP_FILE: "" })).toEqual(["FILES"]);
    expect(names({ ...bucket, CF07_STAGING_MAP_FILE: "streets-2026-12.pmtiles" })).toEqual(["FILES", "MAP_TILES"]);
    expect(prepare({ CF07_STAGING_MAP_BUCKET: "", CF07_STAGING_MAP_FILE: "streets-2026-12.pmtiles" }).error).toMatch(/CF07_STAGING_MAP_BUCKET/);
    expect(prepare({ ...bucket, CF07_STAGING_MAP_FILE: "city.pmtiles" }).error).toMatch(/CF07_STAGING_MAP_FILE/);
  }, 30_000);
  it("declares the binding for the real sign-in sender, and the committed sender is on the onboarded domain", () => {
    const real = prepare({ CF07_STAGING_EMAIL_PROVIDER: "resend", CF07_STAGING_EMAIL_FROM: "", CF07_STAGING_REAL_EMAIL_FROM: "Harvest Staging <noreply@harvest-fixture.org>" }).config;
    expect(real.vars).toMatchObject({ EMAIL_PROVIDER: "resend", EMAIL_FROM: "fixture@example.invalid", STAGING_REAL_EMAIL_FROM: "Harvest Staging <noreply@harvest-fixture.org>" });
    expect(real.vars).not.toHaveProperty("STAGING_REAL_EMAIL_ALLOWLIST");
    expect(real.send_email).toEqual([{ name: "SEND_EMAIL", allowed_sender_addresses: ["noreply@harvest-fixture.org"] }]);
    expect(prepare({ CF07_STAGING_REAL_EMAIL_FROM: "fixture@example.invalid" }).error).toMatch(/CF07_STAGING_REAL_EMAIL_FROM/);
    const committedStaging = JSON.parse(readFileSync("cloudflare/staging.json", "utf8"));
    expect(parseSender(committedStaging.CF07_STAGING_REAL_EMAIL_FROM).email).toBe("noreply@mail.theharvest.io");
    // The recipient list is a Worker secret, never in a committed file.
    expect(Object.keys(committedStaging).some((key) => /ALLOWLIST/.test(key))).toBe(false);
  }, 30_000);
});

describe("the reply address", () => {
  const mail = { to: "person@example.test", subject: "s", text: "t" };
  it("goes to EMAIL_REPLY_TO when set, else to the sender, on both adapters", async () => {
    const sent: unknown[] = [];
    const binding = { send: async (message: unknown) => { sent.push(message); return { messageId: "1" }; } };
    await cloudflareSender({ binding, from: "Harvest <noreply@mail.example.test>", replyTo: "hello@example.test" }).send(mail);
    await cloudflareSender({ binding, from: "Harvest <noreply@mail.example.test>" }).send(mail);
    const client = () => ({ emails: { send: async (message: unknown) => { sent.push(message); return { error: null }; } } });
    await resendSender({ apiKey: "k", from: "noreply@mail.example.test", replyTo: "hello@example.test" }, client as never).send(mail);
    expect(sent.map((message) => (message as { replyTo: string }).replyTo)).toEqual(["hello@example.test", "noreply@mail.example.test", "hello@example.test"]);
  });
  it("reads the setting, and refuses one that is not an address", () => {
    expect(mailConfigFromEnvironment({ RESEND_API_KEY: "k", EMAIL_FROM: "a@example.test" }).replyTo).toBeUndefined();
    expect(mailConfigFromEnvironment({ RESEND_API_KEY: "k", EMAIL_FROM: "a@example.test", EMAIL_REPLY_TO: "Harvest <hello@example.test>" }).replyTo).toBe("hello@example.test");
    for (const value of ["not an address", "a@example.test, b@example.test", "a@example.test\r\nBcc: b@example.test"]) {
      expect(() => mailConfigFromEnvironment({ RESEND_API_KEY: "k", EMAIL_FROM: "a@example.test", EMAIL_REPLY_TO: value })).toThrow("EMAIL_REPLY_TO_INVALID");
    }
  });
});
