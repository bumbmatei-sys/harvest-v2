import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { fileKey } from "../../src/lib/files";
import { socialUploadLimits } from "../../src/lib/social/upload-limits";
import { useKeyProvider } from "../../src/server/connect-key-provider";
import { inspectSocialMedia, inspectsSocialMedia } from "../../src/server/files/social-inspect";
import { confirmSocialUpload, createSocialUpload, getSocialUploadUsage, signSocialUpload } from "../../src/server/files/social-upload";
import { R2FileStorage } from "../../src/server/storage/r2";
import { changeDraft, saveDraft } from "../../src/server/social/drafts";
import { FakeProvider } from "../../src/server/social/fake-provider";
import { postingMediaLifetime, POSTING_MEDIA_LINK_SECONDS, readPostingMedia } from "../../src/server/social/posting-media";
import { runSocialPublisher } from "../../src/server/social/publisher";
import { linkConnection } from "../../src/server/social/service";
import { sweepSocialUploads } from "../../src/server/social/social-upload-cleanup";
import { testDatabase } from "../database";
import { CANARY, depsFor, noNetwork, seedPeople, useTestKeys } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let network: ReturnType<typeof noNetwork>;
let connection: string, youtube: string;
const fake = new FakeProvider({ validSecret: CANARY, accounts: [
  { accountRef: "instagram", platform: "instagram", displayName: "Page" }, { accountRef: "youtube", platform: "youtube", displayName: "Channel" },
] });
const deps = depsFor(fake);
const checksum = "a".repeat(64);
const production = { NODE_ENV: "production", HARVEST_ENV: "production" };
const image = { name: "image.jpg", mime: "image/jpeg", size: 1_024, checksum };
const storage = { deleteObject: vi.fn<(key: string) => Promise<void>>(async () => {}), abortMultipart: vi.fn<(key: string, uploadId: string) => Promise<void>>(async () => {}) };

async function seedFile(options: {
  status: "ready" | "pending" | "uploaded"; size?: number; old?: boolean; multipart?: string; tenant?: string;
}) {
  const id = randomUUID(), tenant = options.tenant ?? people.tenant, actor = tenant === people.tenant ? people.owner : people.outsider;
  const key = fileKey(tenant, id);
  await f.admin.query(`insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,social_upload,media_metadata,created_at,multipart_id)
    values ($1,$2,$3,$4,'photo.jpg','image/jpeg',$5,$6,$7,true,$8,now() - make_interval(hours=>$9),$10)`,
    [id, tenant, actor, key, options.size ?? 1024, checksum, options.status, options.status === "ready" ? { width: 1080, height: 1080 } : null,
      options.old ? 13 : 0, options.multipart ?? null]);
  return { id, key };
}
async function makeDraft(file: string) {
  const { draft } = await saveDraft(f.db, people.owner, people.tenant, {
    type: "post", content: "Sunday welcome", connectionIds: [connection], media: [{ fileId: file }],
  }, deps);
  return draft;
}
async function submit(file: string) {
  const draft = await makeDraft(file);
  const review = await changeDraft(f.db, people.owner, people.tenant, draft.id, { action: "review", version: draft.version }, deps);
  return (await changeDraft(f.db, people.owner, people.tenant, draft.id, {
    action: "publishNow", version: review.draft.version, reviewToken: review.review!.token, timezone: "UTC",
  }, deps)).draft;
}
const run = () => runSocialPublisher(f.workerPool, () => fake, { postingMediaOrigin: "https://fixture.invalid" });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "smedia");
  useTestKeys();
  network = noNetwork();
  connection = (await linkConnection(f.db, people.owner, people.tenant, { accountRef: "instagram", provider: "fake", credential: CANARY }, deps)).connection.id;
  youtube = (await linkConnection(f.db, people.owner, people.tenant, { accountRef: "youtube", provider: "fake", credential: CANARY }, deps)).connection.id;
});
afterEach(() => expect(network).not.toHaveBeenCalled());
afterAll(async () => { network?.mockRestore(); useKeyProvider(null); await f?.close(); });

it("bounds new files by the smaller of the default and selected destination and provides per-destination errors", async () => {
  await expect(createSocialUpload(f.db, people.owner, people.tenant, {
    name: "video.mp4", mime: "video/mp4", size: socialUploadLimits.fileBytes + 1, checksum,
    destinations: [{ connectionId: youtube, type: "post", format: "short" }],
  }, deps)).rejects.toMatchObject({ details: { code: "SOCIAL_UPLOAD_FILE_LIMIT", maxBytes: 4_000_000_000 } });
  await expect(createSocialUpload(f.db, people.owner, people.tenant, {
    ...image, size: 8 * 1024 ** 2 + 1, destinations: [{ connectionId: connection, type: "story" }],
  }, deps)).rejects.toMatchObject({ details: { code: "SOCIAL_UPLOAD_NO_ACCEPTING_DESTINATION",
    destinations: [{ maxBytes: 8 * 1024 ** 2, warning: "MEDIA_TOO_LARGE" }] } });
  const { file, upload, destinations } = await createSocialUpload(f.db, people.owner, people.tenant, {
    name: "video.mp4", mime: "video/mp4", size: 4_000_000_000, checksum, destinations: [{ connectionId: youtube, type: "post", format: "short" }],
  }, deps);
  expect(destinations).toEqual([expect.objectContaining({ accepted: true, maxBytes: 4_000_000_000 })]);
  expect(upload).toMatchObject({ kind: "multipart", partSize: 32 * 1024 * 1024 });
  await f.admin.query("delete from files where id=$1", [file.id]);
});

it("checks a picture through single-request storage, and says so when a file needs more than one request", async () => {
  // The test site's storage (R2): one request per file, and grants signed for the signed-in person.
  const r2 = new R2FileStorage({} as never, "https://fixture.invalid", "fixture-grant-secret-of-enough-length", people.owner);
  const gif = Buffer.from("4749463839610200030080000000000000ffffff2c000000000200030000020344440500" + "3b", "hex");
  const input = { name: "wave.gif", mime: "image/gif", size: gif.length, checksum: createHash("sha256").update(gif).digest("hex") };
  await expect(createSocialUpload(f.db, people.owner, people.tenant, { ...input, size: 10 * 1024 * 1024 + 1 }, deps, r2))
    .rejects.toMatchObject({ details: { code: "MEDIA_TOO_LARGE", maxBytes: 10 * 1024 * 1024 } });
  const { file } = await createSocialUpload(f.db, people.owner, people.tenant, input, deps, r2);
  expect((await signSocialUpload(f.db, people.owner, people.tenant, file.id, {}, r2, deps)).upload).toMatchObject({ method: "PUT", headers: { "Content-Type": "image/gif" } });
  const open = async () => new Blob([gif]).stream() as ReadableStream<Uint8Array>;
  const checked = await confirmSocialUpload(f.db, people.owner, people.tenant, file.id, {},
    { storage: r2, inspects: inspectsSocialMedia, inspectMedia: (stored) => inspectSocialMedia(open, stored), env: production }, deps);
  // Checked, and still waiting for a virus verdict: production releases nothing a scanner has not passed.
  expect(checked.file).toMatchObject({ status: "uploaded", mediaMetadata: { width: 2, height: 3 } });
  await f.admin.query("delete from files where id=$1", [file.id]);
});

const picture = Buffer.from("47494638396102000300800000000000" + "00ffffff2c000000000200030000020344440500" + "3b", "hex");
const testSite = { NODE_ENV: "production", HARVEST_ENV: "staging" };
/** A stored GIF of ours, confirmed under an environment and a scanner. */
async function upload(env: Record<string, string>, options: { bytes?: Buffer; verdict?: unknown; stored?: boolean } = {}) {
  const bytes = options.bytes ?? picture;
  const { file } = await createSocialUpload(f.db, people.owner, people.tenant,
    { name: "wave.gif", mime: "image/gif", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex") }, deps);
  const state = { stored: options.stored ?? true };
  const inspect = vi.fn((stored: { key: string; mime: string; size: number }) => inspectSocialMedia(
    async () => state.stored ? new Blob([new Uint8Array(bytes)]).stream() as ReadableStream<Uint8Array> : null, stored));
  const scan = vi.fn(async () => ("verdict" in options ? options.verdict : "skipped") as "skipped");
  const confirm = () => confirmSocialUpload(f.db, people.owner, people.tenant, file.id, {},
    { storage: {} as never, inspects: inspectsSocialMedia, inspectMedia: inspect, scanner: { scan }, env }, deps);
  const status = async () => (await f.admin.query("select status from files where id=$1", [file.id])).rows[0].status as string;
  return { confirm, inspect, scan, status, state, remove: () => f.admin.query("delete from files where id=$1", [file.id]) };
}

it("releases a skipped scan on the test site only, and blocks a bad or missing verdict everywhere", async () => {
  for (const [env, options, expected] of [
    [production, {}, "uploaded"],
    [testSite, {}, "ready"],
    [testSite, { verdict: "infected" }, "quarantined"],
    [testSite, { verdict: undefined }, "quarantined"],
    [production, { verdict: "infected" }, "quarantined"],
    [production, { verdict: "clean" }, "ready"],
  ] as const) {
    const one = await upload(env, options);
    expect((await one.confirm()).file.status, JSON.stringify([env.HARVEST_ENV, options])).toBe(expected);
    await one.remove();
  }
  // A scanner that cannot answer releases nothing.
  const failing = await upload(testSite);
  failing.scan.mockRejectedValueOnce(new Error("scanner down"));
  await expect(failing.confirm()).rejects.toMatchObject({ details: { code: "MEDIA_UPLOAD_NOT_AVAILABLE" } });
  expect(await failing.status()).toBe("pending");
  await failing.remove();
  // The content check comes first: what is not the picture it claims to be never reaches the scanner.
  const wrong = await upload(testSite, { bytes: Buffer.from("not a picture at all") });
  expect((await wrong.confirm()).file.status).toBe("quarantined");
  expect(wrong.scan).not.toHaveBeenCalled();
  await wrong.remove();
});

it("keeps an unfinished upload to try again, and answers a second confirm without reading the file again", async () => {
  const one = await upload(testSite, { stored: false });
  await expect(one.confirm()).rejects.toMatchObject({ details: { code: "MEDIA_UPLOAD_NOT_AVAILABLE" } });
  expect(await one.status()).toBe("pending");
  one.state.stored = true;
  const first = await one.confirm();
  expect(first.file.status).toBe("ready");
  one.inspect.mockClear(); one.scan.mockClear();
  expect(await one.confirm()).toEqual(first);
  expect(one.inspect).not.toHaveBeenCalled();
  expect(one.scan).not.toHaveBeenCalled();
  await one.remove();
});

const age = (ids: string[], minutes: number) => f.admin.query("update files set updated_at = now() - make_interval(mins => $2) where id = any($1)", [ids, minutes]);
const retired = async (ids: string[]) => (await f.admin.query("select id from files where id = any($1) and social_retired_at is not null", [ids])).rows.map((row) => row.id as string).sort();
const there = async (ids: string[]) => (await f.admin.query("select id from files where id = any($1)", [ids])).rows.map((row) => row.id as string).sort();

it("retires abandoned uploads when a new one starts, and the clean-up removes the file before the record", async () => {
  const abandoned = [await seedFile({ status: "pending", old: true }), await seedFile({ status: "pending", old: true, multipart: "parts" }), await seedFile({ status: "pending", old: true })];
  // Kept: still within its permission (and the hour after), sent and waiting for its check, held by a confirm, and named by a post.
  const recent = await seedFile({ status: "pending" }), sent = await seedFile({ status: "uploaded" });
  await age(abandoned.map((file) => file.id), 70);
  await age([recent.id], 50);
  await age([sent.id], 70);
  // The web app needs no storage key for this: nothing is removed there.
  vi.stubEnv("S3_ENDPOINT", "");
  vi.stubEnv("S3_ACCESS_KEY_ID", "");
  const { file } = await createSocialUpload(f.db, people.owner, people.tenant, image, deps);
  vi.unstubAllEnvs();
  expect(await retired(abandoned.map((one) => one.id))).toEqual(abandoned.map((one) => one.id).sort());
  expect(await retired([recent.id, sent.id])).toEqual([]);
  // A retired upload cannot be signed or confirmed any more.
  await expect(confirmSocialUpload(f.db, people.owner, people.tenant, abandoned[0].id, {}, { storage: {} as never }, deps)).rejects.toMatchObject({ status: 404 });
  // The file cannot be removed: its record stays and names it, and the next sweep takes it.
  storage.deleteObject.mockReset().mockRejectedValue(new Error("storage down"));
  expect(await sweepSocialUploads(f.workerPool, storage)).toMatchObject({ deleted: 0, failed: 3 });
  expect(await there(abandoned.map((one) => one.id))).toHaveLength(3);
  storage.deleteObject.mockReset().mockResolvedValue(undefined);
  expect(await sweepSocialUploads(f.workerPool, storage)).toMatchObject({ deleted: 3, failed: 0 });
  expect(await there(abandoned.map((one) => one.id))).toEqual([]);
  await f.admin.query("delete from files where id = any($1)", [[recent.id, sent.id, file.id]]);
});

it("leaves an upload a confirm holds at that moment, and one a post names", async () => {
  // The draft is saved while its file is usable; the row is then put back to pending.
  const held = await seedFile({ status: "pending" }), drafted = await seedFile({ status: "ready" });
  const { id: draftId } = await makeDraft(drafted.id);
  await f.admin.query("update files set status = 'pending', media_metadata = null where id = $1", [drafted.id]);
  await age([held.id, drafted.id], 70);
  // A confirm takes the row and marks it while the new upload is starting.
  const confirm = await f.admin.connect();
  try {
    await confirm.query("begin");
    await confirm.query("update files set social_confirm_until = now() + interval '10 minutes' where id = $1", [held.id]);
    const starting = createSocialUpload(f.db, people.owner, people.tenant, image, deps);
    await new Promise((done) => setTimeout(done, 300));
    await confirm.query("commit");
    confirm.release();
    const next = await starting;
    expect(await retired([held.id, drafted.id])).toEqual([]);
    await f.admin.query("delete from files where id = $1", [next.file.id]);
  } catch (error) { confirm.release(true); throw error; }
  await f.admin.query("delete from social_posts where draft_id = $1", [draftId]);
  await f.admin.query("delete from social_drafts where id = $1", [draftId]);
  await f.admin.query("delete from files where id = any($1)", [[held.id, drafted.id]]);
});

it("lets only an owner or admin retire, and only in the ministry of the session", async () => {
  const stale = await seedFile({ status: "pending" });
  await age([stale.id], 70);
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  const retire = async (actor: string, session: string, asked: string) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)", [session, actor]);
      return (await client.query("select public.social_upload_retire_stale($1) as n", [asked])).rows[0].n as number;
    } finally { await client.query("rollback"); client.release(); }
  };
  try {
    await expect(retire(people.outsider, people.tenant, people.tenant)).rejects.toThrow();
    await expect(retire(people.outsider, people.other, people.tenant)).rejects.toThrow();
    expect(await retire(people.outsider, people.other, people.other)).toBe(0);
    expect(await retire(people.owner, people.tenant, people.tenant)).toBe(1);
  } finally { await pool.end(); }
  await f.admin.query("delete from files where id=$1", [stale.id]);
});

it("starts the wait again with each permission to send", async () => {
  const pending = await seedFile({ status: "pending" });
  await f.admin.query("update files set updated_at = now() - interval '2 hours' where id = $1", [pending.id]);
  const grants = { presignUpload: async () => ({ url: "https://fixture.invalid", method: "PUT" as const, headers: {}, expiresIn: 300 }) };
  await signSocialUpload(f.db, people.owner, people.tenant, pending.id, {}, grants as never, deps);
  const { file } = await createSocialUpload(f.db, people.owner, people.tenant, image, deps);
  expect(await retired([pending.id])).toEqual([]);
  await f.admin.query("delete from files where id = any($1)", [[pending.id, file.id]]);
});

it("serializes simultaneous upload starts and frees a slot", async () => {
  const pool = new Pool({ connectionString: f.appURL, max: 8 });
  const make = async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)", [people.tenant, people.owner]);
      const id = randomUUID();
      await client.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,social_upload)
        values($1,$2,$3,$4,'file.jpg','image/jpeg',1024,$5,true)`, [id, people.tenant, people.owner, fileKey(people.tenant, id), checksum]);
      await client.query("commit");
      return id;
    } catch (error) { await client.query("rollback"); throw error; } finally { client.release(); }
  };
  try {
    const simultaneous = await Promise.allSettled(Array.from({ length: 8 }, make));
    const created = simultaneous.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
    expect(created).toHaveLength(5);
    expect(simultaneous.filter(result => result.status === "rejected").map(result => result.reason.message))
      .toEqual(Array(3).fill("SOCIAL_UPLOAD_UNFINISHED_LIMIT"));
    await expect(createSocialUpload(f.db, people.owner, people.tenant, image, deps)).rejects.toMatchObject({ details: { code: "SOCIAL_UPLOAD_UNFINISHED_LIMIT" } });
    await f.admin.query("delete from files where id=$1", [created[0]]);
    const retry = await createSocialUpload(f.db, people.owner, people.tenant, image, deps);
    expect(retry.usage.unfinished).toBe(5);
    await f.admin.query("delete from files where id=any($1)", [[...created.slice(1), retry.file.id]]);
  } finally { await pool.end(); }
});

it("warns at 80 percent, enforces the soft total and scopes usage to each ministry", async () => {
  const { fileBytes, ministryBytes, warningFraction } = socialUploadLimits;
  // The storage limit (0397) is smaller than this soft total; it is raised here so that the social total is what is reached.
  await f.admin.query(`create or replace function public.storage_limit_values(out ministry_bytes bigint, out person_files_per_day integer)
    language sql immutable set search_path = pg_catalog, pg_temp as 'select ${ministryBytes * 2}::bigint, 100000'`);
  const existing = [];
  for (let i = 0; i < Math.ceil(ministryBytes * warningFraction / fileBytes); i++) existing.push(await seedFile({ status: "ready", size: fileBytes, tenant: people.other }));
  const usage = () => getSocialUploadUsage(f.db, people.outsider, people.other, deps);
  expect((await usage()).usage).toMatchObject({ usedBytes: 40_000_000_000, level: "warning" });
  expect((await getSocialUploadUsage(f.db, people.owner, people.tenant, deps)).usage.level).toBe("normal");
  while (existing.length * fileBytes + fileBytes < ministryBytes) existing.push(await seedFile({ status: "ready", size: fileBytes, tenant: people.other }));
  existing.push(await seedFile({ status: "ready", size: ministryBytes - existing.length * fileBytes, tenant: people.other }));
  expect((await usage()).usage).toMatchObject({ usedBytes: ministryBytes, level: "limit" });
  await expect(createSocialUpload(f.db, people.outsider, people.other, image, deps)).rejects.toMatchObject({ details: { code: "SOCIAL_UPLOAD_MINISTRY_LIMIT" } });
  // The database holds the same ceiling for a row written past the service.
  await expect(seedFile({ status: "ready", size: 1, tenant: people.other })).rejects.toThrow(/SOCIAL_UPLOAD_MINISTRY_LIMIT/);
  await f.admin.query("delete from files where id=any($1)", [existing.map(file => file.id)]);
});

it("uses worker-only cleanup to abort multipart, remove unconfirmed files, and protect drafts, deliveries and ready media", async () => {
  const old = await seedFile({ status: "pending", old: true, multipart: "multipart-fixture" });
  const uploaded = await seedFile({ status: "uploaded", old: true });
  const current = await seedFile({ status: "pending" });
  const active = await seedFile({ status: "pending", old: true });
  await f.admin.query("update files set social_confirm_until=now()+interval '2 minutes' where id=$1", [active.id]);
  const draftMedia = await seedFile({ status: "ready", old: true });
  await makeDraft(draftMedia.id);
  await f.admin.query("update files set status='uploaded' where id=$1", [draftMedia.id]);
  const deliveryMedia = await seedFile({ status: "ready", old: true });
  const draft = await submit(deliveryMedia.id);
  await f.admin.query("update social_drafts set status='cancelled',version=version+1 where id=$1", [draft.id]);
  await f.admin.query("update files set status='uploaded' where id=$1", [deliveryMedia.id]);
  const ready = await seedFile({ status: "ready", old: true });
  await expect(f.pool.query("select public.social_upload_cleanup_pending()")).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select * from files")).rejects.toMatchObject({ code: "42501" });
  expect(await sweepSocialUploads(f.workerPool, storage)).toEqual({ deleted: 2, failed: 0, backlog: false });
  expect(storage.abortMultipart.mock.calls).toEqual([[old.key, "multipart-fixture"]]);
  expect(storage.deleteObject.mock.calls.map(([key]) => key).sort()).toEqual([old.key, uploaded.key].sort());
  expect((await f.admin.query("select id from files where id=any($1)", [[current.id, active.id, draftMedia.id, deliveryMedia.id, ready.id]])).rowCount).toBe(5);
  expect(await sweepSocialUploads(f.workerPool, storage)).toEqual({ deleted: 0, failed: 0, backlog: false });
  await f.admin.query("update social_posts set status='cancelled',version=version+1 where draft_id=$1", [draft.id]);
});

it("mints a fresh, bounded posting link after a fetch failure and denies expiry, cancellation, retirement and forgery", async () => {
  const file = await seedFile({ status: "ready" });
  const draft = await submit(file.id);
  const links: string[] = [];
  const read = vi.fn(async () => new Response("fixture bytes"));
  const requestLink = (link: string, now = Date.now) => readPostingMedia(() => f.db, new Request(link), new URL(link).pathname.split("/").at(-1)!,
    () => ({ read }), true, now);
  const original = fake.publishPost.bind(fake);
  const publishing = vi.spyOn(fake, "publishPost").mockImplementation(async (credential, request) => {
    const link = request.media[0].url;
    links.push(link);
    expect((await requestLink(link)).status).toBe(200);
    if (links.length === 1) {
      fake.fail("publishPost", "MEDIA_FETCH_FAILED");
      return original(credential, request);
    }
    return { ...(await original(credential, request)), status: "publishing" };
  });
  try {
    expect(await run()).toMatchObject({ retried: 1 });
    const first = (await f.admin.query("select last_error_code from social_posts where id=$1", [draft.destinations[0].id])).rows[0];
    expect(first.last_error_code).toBe("MEDIA_FETCH_FAILED");
    expect((await requestLink(links[0])).status).toBe(404);
    await f.admin.query("update social_posts set next_attempt_at=now(),version=version+1 where id=$1", [draft.destinations[0].id]);
    expect(await run()).toMatchObject({ accepted: 1 });
    expect(links[1]).not.toBe(links[0]);
    expect((await requestLink(links[1], () => Date.now() + POSTING_MEDIA_LINK_SECONDS * 1000)).status).toBe(404);
    expect((await requestLink(links[1] + "a")).status).toBe(404);
    expect((await requestLink(links[1])).status).toBe(200);
    await f.admin.query("update files set social_retired_at=now() where id=$1", [file.id]);
    expect((await requestLink(links[1])).status).toBe(404);
    const other = await seedFile({ status: "ready" });
    const second = await submit(other.id);
    expect(await run()).toMatchObject({ accepted: 1 });
    await changeDraft(f.db, people.owner, people.tenant, second.id, { action: "cancel", version: second.version }, deps);
    expect((await requestLink(links[2])).status).toBe(404);
    expect(postingMediaLifetime()).toBe(7200);
    expect(postingMediaLifetime(900)).toBe(900);
  } finally { publishing.mockRestore(); }
});
