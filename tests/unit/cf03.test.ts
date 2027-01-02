import { createHash, randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { getFileStorage, getStorage, imageStorage } from "../../src/server/storage";
import { R2FileStorage, type FileBucket } from "../../src/server/storage/r2";
import { transferTimeoutMs } from "../../src/lib/put-file";
import { readWorkerSettings, workerSettings, type WorkerBindings } from "../../src/server/worker-settings";
import { checkForLeaks } from "../cf03/leak-scan";

vi.mock("server-only", () => ({}));

const fakeBucket: FileBucket = {
  get: async () => {
    const bytes = new TextEncoder().encode("fake storage");
    return { body: new Response(bytes).body!, size: bytes.length, httpMetadata: { contentType: "text/plain" } };
  },
  put: async () => { throw new Error("Unexpected test write"); },
  delete: async () => { throw new Error("Unexpected test delete"); },
};

const secret = () => randomBytes(40).toString("hex");
const fixture = (): WorkerBindings => ({
  HARVEST_ENV: "production", HARVEST_PRODUCTION_ORIGIN: "https://production.example.invalid", BETTER_AUTH_URL: "https://production.example.invalid",
  APP_DATABASE_NAME: "production_fixture", APP_HYPERDRIVE: { connectionString: "postgres://harvest_app@127.0.0.1/production_fixture" },
  BETTER_AUTH_SECRET: secret(), FILE_GRANT_SECRET: secret(), RESEND_API_KEY: secret(),
  EMAIL_FROM: "fixture@example.invalid", FILES: fakeBucket,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("checks every required production binding and rejects QA settings and another Harvest login", () => {
  const env = fixture();
  expect(readWorkerSettings(env).requirePrivateScan).toBe(true);
  for (const key of Object.keys(env) as (keyof WorkerBindings)[]) {
    expect(() => readWorkerSettings({ ...env, [key]: undefined }), key).toThrow("WORKER_CONFIGURATION_INVALID");
  }
  for (const patch of [
    { HARVEST_ENV: "test" }, { HARVEST_ENV: "preview" }, { HARVEST_QA_SIGN_IN: "preview" }, { QA_SIGN_IN_SECRET: "" }, { QA_SIGN_IN_HELPER_SECRET: "" },
    // QA-2: the test sign-in token makes a production Worker refuse to start, as do the other QA settings.
    { QA_PREVIEW_TOKEN: secret() }, { QA_PREVIEW_TOKEN: "" },
    { BETTER_AUTH_URL: "http://production.example.invalid" },
    { APP_HYPERDRIVE: { connectionString: "postgres://harvest_worker@127.0.0.1/production_fixture" } },
    { FILE_GRANT_SECRET: env.BETTER_AUTH_SECRET },
  ]) {
    expect(() => readWorkerSettings({ ...env, ...patch })).toThrow("WORKER_CONFIGURATION_INVALID");
  }
  expect(readWorkerSettings({ ...env, HARVEST_ENV: "preview", BETTER_AUTH_URL: "https://preview.example.invalid" }).requirePrivateScan).toBe(false);
  const token = secret();
  expect(readWorkerSettings({ ...env, HARVEST_ENV: "preview", BETTER_AUTH_URL: "https://preview.example.invalid", QA_PREVIEW_TOKEN: token }).qaPreviewToken === token).toBe(true);
  expect(readWorkerSettings(env).qaPreviewToken).toBeNull();
  // Founder decision 26 Nov: the permanent staging Worker may carry the token; production never.
  expect(readWorkerSettings({ ...env, HARVEST_ENV: "staging", BETTER_AUTH_URL: "https://staging.example.invalid", QA_PREVIEW_TOKEN: token }).qaPreviewToken === token).toBe(true);
  expect(() => readWorkerSettings({ ...env, QA_PREVIEW_TOKEN: token })).toThrow("WORKER_CONFIGURATION_INVALID");
  for (const patch of [{ HARVEST_ENV: "staging", QA_PREVIEW_TOKEN: "short" }, { HARVEST_ENV: "preview", QA_PREVIEW_TOKEN: "short" }, { HARVEST_ENV: "preview", QA_PREVIEW_TOKEN: env.BETTER_AUTH_SECRET }]) {
    expect(() => readWorkerSettings({ ...env, BETTER_AUTH_URL: "https://preview.example.invalid", ...patch })).toThrow("WORKER_CONFIGURATION_INVALID");
  }
  // A deployed binding names a generated login and database; withDb checks the database name on each connection instead.
  const deployed = readWorkerSettings({ ...env, APP_HYPERDRIVE: { connectionString: "postgresql://cd6b1073dbd0@0a1b2c.hyperdrive.local:5432/5a08?sslmode=disable" } });
  expect(deployed.databaseName).toBe("production_fixture");
});

it("reads distinct runtimes from their bindings and ignores equivalent process variables", () => {
  const env = fixture();
  vi.stubEnv("BETTER_AUTH_SECRET", secret());
  vi.stubEnv("RESEND_API_KEY", secret());
  expect(readWorkerSettings(env).authSecret === env.BETTER_AUTH_SECRET).toBe(true);
  const mail = readWorkerSettings(env).mail;
  expect(mail.provider === "resend" && mail.apiKey === env.RESEND_API_KEY).toBe(true);
  const rotated = secret();
  expect(readWorkerSettings({ ...env, BETTER_AUTH_SECRET: rotated }).authSecret === rotated).toBe(true);
  expect(() => readWorkerSettings({ ...env, BETTER_AUTH_SECRET: undefined })).toThrow("WORKER_CONFIGURATION_INVALID");
});

it("uses the same Node S3 singleton on the ordinary file routes", async () => {
  vi.stubEnv("S3_ENDPOINT", "http://127.0.0.1:1");
  vi.stubEnv("S3_BUCKET", "node-fixture");
  vi.stubEnv("S3_ACCESS_KEY_ID", secret());
  vi.stubEnv("S3_SECRET_ACCESS_KEY", secret());
  vi.stubEnv("S3_REGION", "auto");
  expect(getFileStorage("uploader")).toBe(getStorage());
  expect(getFileStorage(null)).toBe(getStorage());
  const url = new URL(await getStorage().presignDownload("workspace/file", "fixture.txt"));
  expect(url.origin).toBe("http://127.0.0.1:1");
  expect(url.pathname).toBe("/node-fixture/workspace/file");
  expect(url.searchParams.get("response-cache-control")).toBe("private, no-store");
});

it("rejects expired or wrong-method grants and reads bytes through the fake", async () => {
  vi.useFakeTimers();
  const origin = "https://preview.example.invalid";
  const storage = new R2FileStorage(fakeBucket, origin, secret(), "owner");
  const url = await storage.presignDownload("workspaces/test/files/test", "fixture.txt");
  expect((await storage.transfer(new Request(url), async () => "owner")).status).toBe(200);
  expect((await storage.transfer(new Request(url), async () => "peer")).status).toBe(404);
  expect((await storage.transfer(new Request(url, { method: "PUT" }), async () => "owner")).status).toBe(404);
  vi.advanceTimersByTime(60_000);
  expect((await storage.transfer(new Request(url), async () => "owner")).status).toBe(404);
  await expect(storage.inspect("key", { mime: "text/plain", size: 12, name: "fixture.txt" })).resolves.toEqual({
    mime: "text/plain", size: 12, checksum: createHash("sha256").update("fake storage").digest("hex"),
  });
  await expect(storage.inspect("key", { mime: "application/pdf", size: 12, name: "fixture.pdf" })).rejects.toThrow();
});

it("gives a slow upload as long as the device waits for it, and no longer", async () => {
  vi.stubGlobal("FixedLengthStream", class { constructor() { return new TransformStream(); } });
  const limit = vi.spyOn(AbortSignal, "timeout");
  const origin = "https://preview.example.invalid";
  const bucket: FileBucket = { ...fakeBucket, put: async (_key, body) => { await new Response(body).arrayBuffer(); return {}; } };
  const storage = new R2FileStorage(bucket, origin, secret(), "owner");
  const upload = await storage.presignUpload("workspaces/test/files/slow", { name: "a.txt", mime: "text/plain", size: 4, checksum: "a".repeat(64), visibility: "private" });
  const response = await storage.transfer(new Request(upload.url, { method: "PUT", headers: { origin, "content-type": "text/plain", "content-length": "4" }, body: "slow" }), async () => "owner");
  expect(response.status).toBe(201);
  expect(limit).toHaveBeenCalledWith(transferTimeoutMs);
  expect(transferTimeoutMs).toBe(120_000);
});

it("serves an image grant inline with its own type and every other grant as an attachment", async () => {
  const storage = new R2FileStorage(fakeBucket, "https://preview.example.invalid", secret());
  const image = await storage.transfer(new Request(await storage.presignDownload("k", "cover.png", { inlineImage: "image/png" })), async () => undefined);
  expect(image.status).toBe(200);
  expect(image.headers.get("content-type")).toBe("image/png");
  expect(image.headers.get("content-disposition")).toBe("inline");
  const file = await storage.transfer(new Request(await storage.presignDownload("k", "notes.txt")), async () => undefined);
  expect(file.headers.get("content-type")).toBe("application/octet-stream");
  expect(file.headers.get("content-disposition")).toMatch(/^attachment/);
});

it("gives image routes R2 inside the Worker (uploads bound to the signed-in user) and the S3 singleton on Node", async () => {
  vi.stubEnv("S3_ENDPOINT", "http://127.0.0.1:1");
  vi.stubEnv("S3_BUCKET", "node-fixture");
  vi.stubEnv("S3_ACCESS_KEY_ID", secret());
  vi.stubEnv("S3_SECRET_ACCESS_KEY", secret());
  vi.stubEnv("S3_REGION", "auto");
  expect(imageStorage("uploader")()).toBe(getStorage());
  const settings = readWorkerSettings({ ...fixture(), HARVEST_ENV: "staging", BETTER_AUTH_URL: "https://staging.example.invalid" });
  await workerSettings.run(settings, async () => {
    const upload = imageStorage("uploader")();
    expect(upload).toBeInstanceOf(R2FileStorage);
    const grant = await upload.presignUpload("k", { mime: "image/png", size: 4, checksum: "a".repeat(64) });
    expect(new URL(grant.url).origin).toBe("https://staging.example.invalid");
    await expect(imageStorage()().presignUpload("k", { mime: "image/png", size: 4, checksum: "a".repeat(64) })).rejects.toThrow("FILE_UPLOAD_SUBJECT_REQUIRED");
  });
});

it("fails a leak scan without disclosing its canary", () => {
  const canary = secret();
  expect(() => checkForLeaks("fixture", "innocuous", [canary])).not.toThrow();
  expect(() => checkForLeaks("fixture", canary, [canary])).toThrow(/^Unexpected private material in fixture$/);
});
