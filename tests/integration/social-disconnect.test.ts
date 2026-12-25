import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { CANARY, depsFor, linkFixtureAccount, noNetwork, seedPeople, useTestKeys } from "./social-layer-fixture";
import { useKeyProvider } from "../../src/server/connect-key-provider";
import { FakeProvider } from "../../src/server/social/fake-provider";
import { socialPlatforms } from "../../src/lib/social/platforms";
import { connectionUse, disconnectConnection, linkConnection, listConnections, schedulePost, setConnectionEnabled } from "../../src/server/social/service";
import { changeDraft, saveDraft } from "../../src/server/social/drafts";
import { changeApprovalSettings, decideApproval, listApprovalNotices, markApprovalNoticeRead, readApprovalSettings, requestApproval } from "../../src/server/social/approvals";
import { runSocialPublisher } from "../../src/server/social/publisher";
import { runSocialReleases } from "../../src/server/social/release-worker";

vi.mock("server-only", () => ({}));
const fake = new FakeProvider({ validSecret: CANARY, accounts: socialPlatforms.map((platform) => ({ platform, accountRef: platform, displayName: platform })) });
const deps = depsFor(fake);
let f: Awaited<ReturnType<typeof testDatabase>>, p: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;
const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const link = (platform: string) => linkFixtureAccount(f.db, p.owner, p.tenant, fake.accounts.find((a) => a.platform === platform)!, fake);
const content = "Sunday gathering";
const save = async (connectionIds: string[], text = content) => (await saveDraft(f.db, p.owner, p.tenant, { type: "post", content: text, connectionIds }, deps)).draft;
const schedule = async (connectionIds: string[], text = content) => {
  const draft = await save(connectionIds, text);
  return (await changeDraft(f.db, p.owner, p.tenant, draft.id, { action: "schedule", version: draft.version, target: { kind: "time", scheduledFor: new Date(Date.now() + 3_600_000).toISOString(), timezone: "UTC" } }, deps)).draft;
};
const draftRow = async (id: string) => (await q("select status, document, review_hash from social_drafts where id = $1", [id])).rows[0];
const deliveries = async (id: string) => (await q("select connection_id, status from social_posts where draft_id = $1 order by connection_id", [id])).rows;
const releases = async () => (await q("select connection_id, external_account_ref, tries, gave_up_at from social_releases order by created_at")).rows;
const releaseNow = () => q("update social_releases set next_try_at = now() - interval '1 second'");
const run = () => runSocialReleases(f.workerPool, () => fake);
const dbMessage = async (promise: Promise<unknown>) => { try { await promise; return ""; } catch (e) { const c = e as { message?: string; cause?: { message?: string } }; return `${c.cause?.message ?? ""} ${c.message ?? ""}`; } };

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true }); p = await seedPeople(f, "dc"); useTestKeys(); spy = noNetwork();
}, 60_000);
afterAll(async () => { spy?.mockRestore(); useKeyProvider(null); await f?.close(); });

it("removes the account at once, takes it off waiting posts and turns a post with no account left into a draft, leaving sent ones alone", async () => {
  const gone = await link("facebook"), kept = await link("linkedin");
  const sent = await schedule([gone], "Already out");
  await q("update social_posts set scheduled_for = now() - interval '1 minute', next_attempt_at = now() - interval '1 minute', version = version + 1 where draft_id = $1", [sent.id]);
  expect(await runSocialPublisher(f.workerPool, () => fake)).toMatchObject({ published: 1 });
  const only = await schedule([gone], "Only there"), both = await schedule([gone, kept], "Both places"), unsent = await save([gone, kept], "Not scheduled yet");
  const loose = (await schedulePost(f.db, p.owner, p.tenant, { connectionId: gone, content: "Direct", scheduledFor: new Date(Date.now() + 3_600_000).toISOString() }, deps)).post;
  const before = await draftRow(sent.id);
  expect(await connectionUse(f.db, p.admin, p.tenant, gone, deps)).toEqual({ scheduledPosts: 3 });

  await disconnectConnection(f.db, p.admin, p.tenant, gone, deps);
  expect((await listConnections(f.db, p.owner, p.tenant, deps)).connections.map((c) => c.id)).toEqual([kept]);
  expect(await draftRow(only.id)).toMatchObject({ status: "draft", document: { connectionIds: [] }, review_hash: null });
  expect(await deliveries(only.id)).toEqual([{ connection_id: gone, status: "cancelled" }]);
  expect(await draftRow(both.id)).toMatchObject({ status: "submitted" });
  expect(Object.fromEntries((await deliveries(both.id)).map((r) => [r.connection_id, r.status]))).toEqual({ [gone]: "cancelled", [kept]: "scheduled" });
  expect(await draftRow(unsent.id)).toMatchObject({ status: "draft", document: { connectionIds: [kept] } });
  expect((await q("select status, scheduled_for from social_posts where id = $1", [loose.id])).rows[0]).toEqual({ status: "draft", scheduled_for: null });
  expect(await draftRow(sent.id)).toEqual(before);
  expect(await deliveries(sent.id)).toEqual([{ connection_id: gone, status: "published" }]);
  expect((await q("select count(*)::int n from audit_logs where action = 'social.connection_disconnect' and target_id = $1", [gone])).rows[0].n).toBe(1);
  // It cannot be used, removed or switched on again.
  await expect(setConnectionEnabled(f.db, p.owner, p.tenant, gone, true, deps)).rejects.toMatchObject({ status: 404 });
  await expect(disconnectConnection(f.db, p.owner, p.tenant, gone, deps)).rejects.toMatchObject({ status: 404 });
  await expect(schedulePost(f.db, p.owner, p.tenant, { connectionId: gone, content: "x", scheduledFor: null }, deps)).rejects.toMatchObject({ status: 404 });
  // Outside a disconnect the database still refuses to send a submitted post back to draft.
  expect(await dbMessage(q("update social_drafts set status = 'draft', version = version + 1 where id = $1", [both.id]))).toMatch(/invalid draft transition/);
});

it("asks the provider with growing waits and, after the last try, tells owners and admins in the app", async () => {
  await q("truncate social_approval_notices");
  await q("delete from social_releases");
  const id = await link("threads");
  await disconnectConnection(f.db, p.owner, p.tenant, id, deps);
  expect(await releases()).toEqual([{ connection_id: id, external_account_ref: "threads", tries: 0, gave_up_at: null }]);
  const waits: number[] = [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    fake.fail("removeAccount", "UNAVAILABLE", 1);
    expect(await run()).toEqual(attempt < 6 ? { removed: 0, waiting: 1, gaveUp: 0 } : { removed: 0, waiting: 0, gaveUp: 1 });
    // Not handed out again before its wait is over.
    expect(await run()).toEqual({ removed: 0, waiting: 0, gaveUp: 0 });
    if (attempt < 6) waits.push((await q("select extract(epoch from next_try_at - now())::float8 s from social_releases")).rows[0].s);
    await releaseNow();
  }
  expect(waits).toEqual([...waits].sort((a, b) => a - b));
  expect(waits[0]).toBeLessThan(120); expect(waits[4]).toBeGreaterThan(80_000);
  expect(await run()).toEqual({ removed: 0, waiting: 0, gaveUp: 0 });
  expect((await q("select recipient_user_id, kind, approval_id from social_approval_notices order by 1")).rows)
    .toEqual([p.admin, p.owner].sort().map((user) => ({ recipient_user_id: user, kind: "release_failed", approval_id: null })));
  const mine = await listApprovalNotices(f.db, p.admin, p.tenant, deps);
  expect(mine).toMatchObject({ unread: 1, notices: [{ kind: "release_failed", approvalId: null }] });
  await markApprovalNoticeRead(f.db, p.admin, p.tenant, mine.notices[0].id, deps);
  expect((await listApprovalNotices(f.db, p.admin, p.tenant, deps)).unread).toBe(0);
});

it("forgets a confirmed removal, and never removes an account that was connected again", async () => {
  await q("delete from social_releases");
  const first = await link("twitter");
  await disconnectConnection(f.db, p.owner, p.tenant, first, deps);
  fake.removed.length = 0;
  expect(await run()).toEqual({ removed: 1, waiting: 0, gaveUp: 0 });
  expect(fake.removed).toEqual(["twitter"]); expect(await releases()).toEqual([]);
  const second = await link("twitter");
  expect(second).not.toBe(first);
  await disconnectConnection(f.db, p.owner, p.tenant, second, deps);
  const third = (await linkConnection(f.db, p.owner, p.tenant, { provider: "fake", credential: CANARY, accountRef: "twitter" }, deps)).connection.id;
  fake.removed.length = 0;
  expect(await releases()).toEqual([]);
  expect(await run()).toEqual({ removed: 0, waiting: 0, gaveUp: 0 });
  expect(fake.removed).toEqual([]);
  expect((await listConnections(f.db, p.owner, p.tenant, deps)).connections.map((c) => c.id)).toContain(third);
});

it("removes a switched-off account, and keeps one the provider reports gone listed without asking to remove it", async () => {
  await q("delete from social_releases");
  const off = await link("tiktok"), reported = await link("instagram");
  await setConnectionEnabled(f.db, p.owner, p.tenant, off, false, deps);
  await disconnectConnection(f.db, p.owner, p.tenant, off, deps);
  await q("update social_connections set status = 'revoked', health = 'failing', health_code = 'account_disconnected', version = version + 1 where id = $1", [reported]);
  expect((await releases()).map((r) => r.external_account_ref)).toEqual(["tiktok"]);
  const listed = (await listConnections(f.db, p.owner, p.tenant, deps)).connections.map((c) => c.id);
  expect(listed).toContain(reported); expect(listed).not.toContain(off);
});

it("asks again for approval when a post loses an account", async () => {
  const gone = await link("pinterest"), kept = (await listConnections(f.db, p.owner, p.tenant, deps)).connections.find((c) => c.platform === "linkedin")!.id;
  const { settings } = await readApprovalSettings(f.db, p.owner, p.tenant, deps);
  await changeApprovalSettings(f.db, p.owner, p.tenant, { mode: "required", selfApproval: "always", version: settings.version }, deps);
  const draft = await save([gone, kept], "Needs a second look");
  const { approval } = await requestApproval(f.db, p.owner, p.tenant, { draftId: draft.id }, deps);
  await decideApproval(f.db, p.owner, p.tenant, approval.id, { version: approval.version, decision: "approve" }, deps);
  await disconnectConnection(f.db, p.owner, p.tenant, gone, deps);
  expect((await q("select status from social_approvals where id = $1", [approval.id])).rows[0].status).toBe("superseded");
});

it("is for owners and admins only, within their own ministry, and keeps the release table closed", async () => {
  const id = await link("bluesky");
  for (const user of [p.member, p.viewer, p.outsider]) {
    await expect(connectionUse(f.db, user, p.tenant, id, deps)).rejects.toMatchObject({ status: 403 });
    await expect(disconnectConnection(f.db, user, p.tenant, id, deps)).rejects.toMatchObject({ status: 403 });
  }
  await expect(disconnectConnection(f.db, p.outsider, p.other, id, deps)).rejects.toMatchObject({ status: 404 });
  expect((await q("select relrowsecurity and relforcerowsecurity ok from pg_class where relname = 'social_releases'")).rows[0].ok).toBe(true);
  await expect(f.db.execute("select * from social_releases")).rejects.toThrow();
  await expect(f.db.execute("select public.social_release_claim(1)")).rejects.toThrow();
  await expect(f.workerPool.query("select * from social_releases")).rejects.toMatchObject({ code: "42501" });
  expect(spy).not.toHaveBeenCalled();
});

it("runs the removals from the posting worker script", async () => {
  await q("delete from social_releases");
  const id = await link("youtube");
  await disconnectConnection(f.db, p.owner, p.tenant, id, deps);
  const out = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/run-social-publisher.ts"],
    { env: { NODE_ENV: "test", PATH: process.env.PATH, HOME: process.env.HOME, HARVEST_CONNECT_TEST_KEY: "44".repeat(32), HARVEST_SOCIAL_PUBLISHER: "test", WORKER_DATABASE_URL: f.workerURL }, timeout: 30_000 });
  expect(JSON.parse(out.stdout)).toMatchObject({ releases: { removed: 1, waiting: 0, gaveUp: 0 } });
  expect(await releases()).toEqual([]);
});

it("leaves no removed account on a post after two removals, moves the rest as a whole and copies without the removed one", async () => {
  await q("truncate social_approval_notices, social_approvals, social_approval_settings cascade");
  const a = await link("facebook"), b = await link("threads");
  const post = await schedule([a, b], "Two, then none");
  await disconnectConnection(f.db, p.owner, p.tenant, b, deps);
  // The rest moves as a whole, and a copy names only what is left.
  const version = (await q("select version from social_drafts where id = $1", [post.id])).rows[0].version;
  const at = new Date(Date.now() + 7_200_000).toISOString();
  await changeDraft(f.db, p.owner, p.tenant, post.id, { action: "move", version, target: { kind: "time", scheduledFor: at, timezone: "UTC" } }, deps);
  expect((await q("select status, scheduled_for from social_posts where draft_id = $1 and connection_id = $2", [post.id, a])).rows[0]).toEqual({ status: "scheduled", scheduled_for: new Date(at) });
  const copy = (await changeDraft(f.db, p.owner, p.tenant, post.id, { action: "duplicate", version: version + 1 }, deps)).draft;
  expect((await draftRow(copy.id)).document.connectionIds).toEqual([a]);
  await disconnectConnection(f.db, p.owner, p.tenant, a, deps);
  expect(await draftRow(post.id)).toMatchObject({ status: "draft", document: { connectionIds: [] } });
  // It is not stuck: a new account can be chosen and scheduled.
  const fresh = await link("telegram");
  const row = (await q("select version, document from social_drafts where id = $1", [post.id])).rows[0];
  const { draft: saved } = await changeDraft(f.db, p.owner, p.tenant, post.id, { action: "save", version: row.version, document: { ...row.document, connectionIds: [fresh] } }, deps);
  const { draft: again } = await changeDraft(f.db, p.owner, p.tenant, post.id, { action: "schedule", version: saved.version, target: { kind: "time", scheduledFor: at, timezone: "UTC" } }, deps);
  expect(again).toMatchObject({ status: "submitted" });
});
