import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, getPublicCommunity } from "../../src/server/community-joining";
import { listLiveEvents, recordLiveHeartbeat, saveLiveEvent } from "../../src/server/community-live";
import { communityLiveCommentsRoute, listLiveComments, moderateLiveComment, postLiveComment, reportLiveComment } from "../../src/server/community-live-comments";
import { actInLiveControlRoom, communityLiveControlRoute, getLiveControlRoom } from "../../src/server/community-live-control";
import { listNotifications } from "../../src/server/community-notifications";
import { moderateMember } from "../../src/server/community-moderation";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

const { authenticate } = vi.hoisted(() => ({ authenticate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => ({ api: { getSession: authenticate } }) }));

const slug = "synthetic-live-chat", otherSlug = "synthetic-live-other", foreignSlug = "synthetic-live-foreign";
const [owner, admin, mod, author, reader, outside] = ["owner", "admin", "mod", "author", "reader", "outside"].map((id) => `live-chat-${id}`);
const email = (user: string) => `${user}@example.invalid`;
const compose = (body: string) => ({ body, clientId: randomUUID() });
let f: Awaited<ReturnType<typeof testDatabase>>, pool: Pool, db: typeof f.db;
let tenant: string, club: string;

async function createPublished(user: string, workspace: string, address: string) {
  const { id } = await createCommunity(db, user, workspace, { slug: address, name: `Synthetic ${address}` });
  const { version } = await getCommunity(db, user, workspace, id);
  const updated = await updateCommunity(db, user, workspace, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(db, user, workspace, id, { version: updated.version, published: true });
  return id;
}

async function join(user: string, address: string) {
  const page = await getPublicCommunity(db, address);
  if (!page) throw new Error("Synthetic community missing");
  await enterCommunity(db, user, address, { adult: true, rulesVersion: page.rulesVersion, questionsVersion: page.questionsVersion });
}

async function live(comments: "held" | "open" | "off" = "open", address = slug, actor = owner) {
  const config = { title: "Synthetic Live", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString(), commentsMode: comments };
  const scheduled = await saveLiveEvent(db, actor, address, null, { ...config, state: "scheduled", version: 0 });
  return saveLiveEvent(db, actor, address, scheduled.id, { ...config, state: "live", version: scheduled.version });
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: f.appURL, max: 6, statement_timeout: 15_000 });
  db = drizzle(pool, { schema });
  await db.insert(schema.users).values([owner, admin, mod, author, reader, outside].map((id) => ({ id, name: id, email: email(id) })));
  tenant = (await createWorkspace(db, owner, "Synthetic Live ministry")).tenantId;
  const foreign = (await createWorkspace(db, outside, "Synthetic foreign Live ministry")).tenantId;
  await putMember(db, owner, tenant, email(admin), "admin");
  club = await createPublished(owner, tenant, slug);
  await createPublished(owner, tenant, otherSlug);
  await createPublished(outside, foreign, foreignSlug);
  for (const user of [mod, author, reader]) await join(user, slug);
  await join(reader, otherSlug);
  await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [club, mod]);
});

beforeEach(async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_COMMENTS", "enabled");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  await f.admin.query("update community_live_comments set created_at=now()-interval '11 minutes'");
});

afterAll(async () => { vi.unstubAllEnvs(); await pool?.end(); await f?.close(); });

it("keeps held comments private, processes moderation revisions and deletes the content", async () => {
  const event = await live("held");
  const input = compose("Synthetic hidden body");
  const first = await postLiveComment(db, author, slug, event.id, input);
  expect(first).toMatchObject({ replayed: false, comment: { state: "held", seq: "1", rev: "1", mine: true } });
  expect(await postLiveComment(db, author, slug, event.id, input)).toEqual({ ...first, replayed: true });
  await expect(postLiveComment(db, author, slug, event.id, { ...input, body: "Changed" })).rejects.toMatchObject({ status: 409 });
  expect(await listLiveComments(db, reader, slug, event.id)).toEqual({ eventState: "live", cursor: "0", comments: [], hasMore: false });
  await expect(listLiveComments(db, reader, slug, event.id, "0", true)).rejects.toMatchObject({ status: 404 });
  expect((await listLiveComments(db, mod, slug, event.id, "0", true)).comments).toMatchObject([{ state: "held", heldReason: "mode" }]);

  const update = (action: string, rev: string, user = mod) => moderateLiveComment(db, user, slug, event.id, first.comment.id, { action, rev });
  const approved = (await update("approve", "1")).comment;
  expect(approved).toMatchObject({ body: input.body, rev: "2", seq: "1", state: "visible" });
  const visible = (await listLiveComments(db, reader, slug, event.id)).comments[0];
  expect(visible).toMatchObject({ rev: "2", mine: false });
  for (const field of ["authorId", "clientId", "bodyHash", "email", "heldReason"]) expect(visible).not.toHaveProperty(field);
  expect((await update("pin", approved.rev)).comment).toMatchObject({ rev: "3", pinnedAt: expect.any(String) });
  const report = () => reportLiveComment(db, reader, slug, event.id, first.comment.id, { reason: "spam" });
  expect(await report()).toEqual({ reported: true });
  expect(await report()).toEqual({ reported: true });
  const { rows: [openReport] } = await f.admin.query("select id from community_reports where target_id=$1", [first.comment.id]);
  for (const host of [owner, admin, mod]) {
    expect((await withUser(db, host, async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id',${tenant},true)`);
      return tx.execute(sql`select id,reporter_id from public.community_reports where id=${openReport.id}::uuid`);
    })).rows).toEqual([]);
  }
  expect((await withUser(db, mod, (tx) => tx.execute(sql`select public.community_report_decide_forum(${slug},${openReport.id}::uuid,'remove') as result`))).rows)
    .toEqual([{ result: { outcome: "not_found", id: null } }]);
  expect((await f.admin.query("select status from community_reports where id=$1", [openReport.id])).rows).toEqual([{ status: "open" }]);
  const hidden = (await update("hide", "3")).comment;
  expect(hidden).toMatchObject({ rev: "4", pinnedAt: null, state: "hidden" });
  expect((await f.admin.query("select status from community_reports where target_id=$1", [first.comment.id])).rows).toEqual([{ status: "actioned" }]);
  expect((await listLiveComments(db, reader, slug, event.id, "3")).comments).toEqual([{ id: first.comment.id, seq: "1", rev: "4", state: "removed" }]);
  await expect(update("delete", "3")).rejects.toMatchObject({ status: 409 });
  expect((await update("delete", "4", admin)).comment).toEqual({ id: first.comment.id, seq: "1", rev: "5", state: "removed" });
  expect((await f.admin.query("select body,body_hash from community_live_comments where id=$1", [first.comment.id])).rows).toEqual([{ body: null, body_hash: null }]);
  expect((await listLiveComments(db, reader, slug, event.id, "4")).comments).toEqual([{ id: first.comment.id, seq: "1", rev: "5", state: "removed" }]);
  expect(JSON.stringify((await f.admin.query("select metadata from audit_logs where target_id=$1", [first.comment.id])).rows)).not.toContain(input.body);
});

it("keeps commit order on separate connections when a lower revision is delayed", async () => {
  const event = await live();
  const slow = await pool.connect(), waiting = await pool.connect();
  try {
    await slow.query("begin");
    await waiting.query("begin");
    await slow.query("select set_config('app.user_id',$1,true)", [author]);
    await waiting.query("select set_config('app.user_id',$1,true)", [reader]);
    const pid = (await waiting.query("select pg_backend_pid() as pid")).rows[0].pid;
    const first = await slow.query("select public.community_live_comment_post($1,$2,$3,'Synthetic first') as result", [slug, event.id, randomUUID()]);
    expect(first.rows[0].result.comment.rev).toBe("1");
    const second = waiting.query("select public.community_live_comment_post($1,$2,$3,'Synthetic second') as result", [slug, event.id, randomUUID()]);
    await vi.waitFor(async () => {
      expect((await f.admin.query("select cardinality(pg_blocking_pids($1)) as n", [pid])).rows[0].n).toBe(1);
    });
    expect((await listLiveComments(db, owner, slug, event.id)).comments).toEqual([]);
    await slow.query("commit");
    expect((await second).rows[0].result.comment.rev).toBe("2");
    const page = await listLiveComments(db, owner, slug, event.id);
    expect(page.comments.map((comment) => comment.rev)).toEqual(["1"]);
    await waiting.query("commit");
    expect(await listLiveComments(db, owner, slug, event.id, page.cursor)).toMatchObject({ cursor: "2", comments: [{ rev: "2", seq: "2" }] });
  } finally { await Promise.all([slow.query("rollback"), waiting.query("rollback")]); slow.release(); waiting.release(); }
});

it("deduplicates parallel submissions and rejects competing moderation after a version changes", async () => {
  const event = await live();
  const input = compose("Synthetic concurrent request");
  const submissions = await Promise.all([postLiveComment(db, author, slug, event.id, input), postLiveComment(db, author, slug, event.id, input)]);
  expect(submissions.map((result) => result.replayed).sort()).toEqual([false, true]);
  expect(new Set(submissions.map((result) => result.comment.id)).size).toBe(1);
  const { id, rev } = submissions[0].comment;
  const outcomes = await Promise.allSettled([moderateLiveComment(db, mod, slug, event.id, id, { action: "hold", rev }),
    moderateLiveComment(db, admin, slug, event.id, id, { action: "hide", rev })]);
  expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(outcomes.filter((result) => result.status === "rejected")[0].reason).toMatchObject({ status: 409 });
  await f.admin.query("update community_memberships set role='member' where community_id=$1 and user_id=$2", [club, mod]);
  try {
    await expect(moderateLiveComment(db, mod, slug, event.id, id, { action: "approve", rev: "2" })).rejects.toMatchObject({ status: 404 });
  } finally { await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [club, mod]); }
});

it("enforces publication, tenant scope, banned and muted membership, and both SQL role boundaries", async () => {
  const event = await live(), off = await live("off"), otherEvent = await live("open", otherSlug), foreign = await live("open", foreignSlug, outside);
  await expect(postLiveComment(db, author, slug, off.id, compose("Closed"))).rejects.toMatchObject({ status: 409 });
  for (const [address, id] of [[otherSlug, event.id], [slug, otherEvent.id], [foreignSlug, foreign.id]]) {
    await expect(postLiveComment(db, author, address, id, compose("Wrong scope"))).rejects.toMatchObject({ status: 404 });
    await expect(listLiveComments(db, author, address, id)).rejects.toMatchObject({ status: 404 });
  }
  await expect(postLiveComment(db, admin, slug, event.id, compose("Staff do not post without membership"))).rejects.toMatchObject({ status: 404 });
  await moderateMember(db, owner, slug, { userId: author, action: "mute", days: 1 });
  try {
    await expect(postLiveComment(db, author, slug, event.id, compose("Muted"))).rejects.toMatchObject({ status: 403 });
    await moderateMember(db, owner, slug, { userId: author, action: "ban" });
    await expect(listLiveComments(db, author, slug, event.id)).rejects.toMatchObject({ status: 404 });
    await expect(postLiveComment(db, author, slug, event.id, compose("Banned"))).rejects.toMatchObject({ status: 404 });
  } finally {
    await f.admin.query("update community_memberships set status='active',muted_until=null where community_id=$1 and user_id=$2", [club, author]);
    await f.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant') on conflict do nothing", [tenant, author, club]);
  }
  expect((await f.admin.query("select relrowsecurity,relforcerowsecurity from pg_class where oid='public.community_live_comments'::regclass")).rows[0])
    .toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  await expect(f.workerPool.query("select id from public.community_live_comments")).rejects.toMatchObject({ code: "42501" });
  for (const statement of [sql`select * from public.community_live_comments`, sql`update public.community_live_comments set body='forged'`,
    sql`select public.community_live_comment_context(${slug},true)`]) {
    await expect(withUser(db, owner, async (tx) => {
      await tx.execute(sql`select set_config('app.community_definer_tenant',${tenant},true),set_config('app.live_community',${club},true)`);
      return tx.execute(statement);
    })).rejects.toMatchObject({ cause: { code: "42501" } });
  }
});

it("limits posts across a community, validates payloads, and pages at most fifty revisions", async () => {
  const event = await live(), second = await live();
  expect(() => postLiveComment(db, author, slug, event.id, compose("a".repeat(301)))).toThrow();
  const oversized = await withUser(db, author, (tx) => tx.execute(sql`select public.community_live_comment_post(${slug},${event.id}::uuid,${randomUUID()}::uuid,${"a".repeat(301)}) result`));
  expect(oversized.rows[0].result).toEqual({ outcome: "invalid" });
  await postLiveComment(db, author, slug, event.id, compose("Synthetic within limits"));
  await expect(postLiveComment(db, author, slug, second.id, compose("Synthetic too quickly"))).rejects.toMatchObject({ status: 429 });
  await f.admin.query(`insert into community_live_comments(tenant_id,community_id,event_id,author_id,client_id,body,body_hash,state,was_visible,seq,rev)
    select $1,$2,$3,$4,gen_random_uuid(),'Synthetic historical body',repeat('0',64),'visible',true,n,n from generate_series(2,300) n`, [tenant, club, event.id, author]);
  await f.admin.query("update community_live_events set comment_rev=300 where id=$1", [event.id]);
  await expect(postLiveComment(db, reader, slug, second.id, compose("Synthetic community budget"))).rejects.toMatchObject({ status: 429 });
  const page = await listLiveComments(db, reader, slug, event.id);
  expect(page).toMatchObject({ cursor: "50", hasMore: true });
  expect(page.comments).toHaveLength(50);
  const next = await listLiveComments(db, reader, slug, event.id, page.cursor);
  expect(next.comments[0].rev).toBe("51");
  expect(next.cursor).toBe("100");
});

it("gates production and checks the origin and streamed payload before any write handler", async () => {
  const handler = vi.fn(async () => ({}));
  const route = communityLiveCommentsRoute(handler, true);
  const context = { params: Promise.resolve({}) };
  const request = (origin: string, body: string) => new Request("http://localhost:3000/api/test", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body,
  });
  authenticate.mockResolvedValue({ user: { id: author } });
  expect((await route(request("https://example.invalid", "{}"), context)).status).toBe(403);
  expect(authenticate).not.toHaveBeenCalled();
  expect((await route(request("http://localhost:3000", "x".repeat(5000)), context)).status).toBe(413);
  vi.stubEnv("NODE_ENV", "production");
  try { expect((await route(request("http://localhost:3000", "{}"), context)).status).toBe(404); }
  finally { vi.stubEnv("NODE_ENV", "test"); }
  expect(handler).not.toHaveBeenCalled();
});

it("runs the scheduled-to-replay control-room lifecycle with scoped held and report queues", async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "enabled");
  const provider = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected network in Live control test"));
  const controlSlug = "synthetic-live-control";
  const community = await createPublished(owner, tenant, controlSlug);
  for (const user of [mod, author, reader]) await join(user, controlSlug);
  await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [community, mod]);
  const startsAt = new Date(Date.now() + 3_600_000).toISOString();
  const input = { title: "Synthetic control room", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: startsAt, commentsMode: "held" };
  const event = await saveLiveEvent(db, owner, controlSlug, null, { ...input, state: "scheduled", version: 0 });
  const next = await saveLiveEvent(db, owner, controlSlug, null, { ...input, title: "Second synthetic slot", state: "scheduled", version: 0,
    scheduledStart: new Date(Date.now() + 7_200_000).toISOString() });
  const act = (who: string, action: string, version: number) => actInLiveControlRoom(db, who, controlSlug, event.id, { kind: "event", action, version });
  const room = (who: string) => getLiveControlRoom(db, who, controlSlug, event.id);
  try {
    const planned = await getLiveControlRoom(db, mod, controlSlug);
    expect(planned).toMatchObject({ activeEvent: null, canManage: false, selectedEvent: { id: event.id }, schedule: [{ id: event.id }, { id: next.id }] });
    expect(planned.selectedEvent).not.toHaveProperty("provider_video_id");
    await expect(getLiveControlRoom(db, reader, controlSlug)).rejects.toMatchObject({ status: 404 });
    await expect(getLiveControlRoom(db, outside, controlSlug)).rejects.toMatchObject({ status: 404 });
    await expect(getLiveControlRoom(db, owner, otherSlug, event.id)).rejects.toMatchObject({ status: 404 });
    await expect(act(mod, "start", event.version)).rejects.toMatchObject({ status: 404 });
    await expect(act(admin, "replay", event.version)).rejects.toMatchObject({ status: 409 });
    const starts = await Promise.allSettled([act(owner, "start", event.version), act(admin, "start", event.version)]);
    expect(starts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(starts.filter((result) => result.status === "rejected")[0].reason).toMatchObject({ status: 409 });
    const started = (await room(owner)).activeEvent!;
    expect(started).toMatchObject({ id: event.id, state: "live", version: 2, autoCloseDue: false });

    const held = (await postLiveComment(db, author, controlSlug, event.id, compose("Synthetic staged comment"))).comment;
    const own = (await postLiveComment(db, mod, controlSlug, event.id, compose("Synthetic moderator comment"))).comment;
    expect((await room(mod)).queues).toMatchObject({ heldCount: 1, held: [{ id: held.id }] });
    const decide = (who: string, commentId: string, action: string, rev: string) =>
      actInLiveControlRoom(db, who, controlSlug, event.id, { kind: "comment", commentId, decision: { action, rev } });
    await expect(decide(mod, held.id, "approve", held.rev)).resolves.toMatchObject({ kind: "comment", comment: { state: "visible", rev: "3" } });
    await decide(admin, own.id, "approve", own.rev);
    await reportLiveComment(db, reader, controlSlug, event.id, held.id, { reason: "spam" });
    await reportLiveComment(db, reader, controlSlug, event.id, own.id, { reason: "other" });
    const queue = (await room(mod)).queues;
    expect(queue).toMatchObject({ heldCount: 0, reportedCommentCount: 1, reports: [{ commentId: held.id, count: 1, reasons: ["spam"] }] });
    expect((await room(admin)).queues.reportedCommentCount).toBe(2);
    expect(JSON.stringify(queue)).not.toContain(reader);
    await expect(decide(mod, own.id, "hide", "4")).rejects.toMatchObject({ status: 403 });
    await decide(mod, held.id, "hide", "3");
    expect((await room(mod)).queues.reportedCommentCount).toBe(0);
    const [ownReport] = (await room(admin)).queues.reports;
    expect(ownReport).toMatchObject({ commentId: own.id, state: "visible" });
    await expect(decide(mod, own.id, "dismiss", ownReport.rev)).rejects.toMatchObject({ status: 403 });
    await expect(decide(admin, own.id, "dismiss", ownReport.rev)).resolves.toMatchObject({ comment: { id: own.id, state: "visible", rev: ownReport.rev } });
    expect((await room(admin)).queues.reportedCommentCount).toBe(0);

    await f.admin.query(`insert into community_live_comments(tenant_id,community_id,event_id,author_id,client_id,body,body_hash,state,held_reason,was_visible,seq,rev)
      select $1,$2,$3,$4,gen_random_uuid(),'Synthetic queue entry',repeat('0',64),'held','mode',false,n,n from generate_series(6,27) n`,
      [tenant, community, event.id, author]);
    await f.admin.query("update public.community_live_events set comment_rev=27 where id=$1", [event.id]);
    const bounded = (await room(mod)).queues;
    expect(bounded.heldCount).toBe(22);
    expect(bounded.held).toHaveLength(20);

    await f.admin.query("update public.community_live_events set started_at=now()-interval '13 hours' where id=$1", [event.id]);
    expect((await room(owner)).activeEvent?.autoCloseDue).toBe(true);
    await expect(act(owner, "end", event.version)).rejects.toMatchObject({ status: 409 });
    await expect(act(admin, "end", started.version)).resolves.toMatchObject({ event: { state: "ended", version: 3 } });
    expect((await room(owner)).activeEvent).toBeNull();
    await expect(act(owner, "replay", 3)).resolves.toMatchObject({ event: { state: "replay", version: 4 } });
    expect((await room(admin)).selectedEvent?.state).toBe("replay");
    expect((await f.admin.query("select metadata->>'to' as state from audit_logs where target_id=$1 and action='community.live.save' order by (metadata->>'version')::integer", [event.id])).rows)
      .toEqual(["scheduled", "live", "ended", "replay"].map((state) => ({ state })));
    expect(provider).not.toHaveBeenCalled();
  } finally { provider.mockRestore(); }
});

it("gates the control room before auth and refuses direct worker and unauthorized app reads", async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "off");
  const handler = vi.fn(async () => ({}));
  const route = communityLiveControlRoute(handler);
  const context = { params: Promise.resolve({}) };
  const request = () => new Request("http://localhost:3000/api/control-room-test");
  expect((await route(request(), context)).status).toBe(404);
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "enabled");
  vi.stubEnv("NODE_ENV", "production");
  try { expect((await route(request(), context)).status).toBe(404); }
  finally { vi.stubEnv("NODE_ENV", "test"); }
  expect(handler).not.toHaveBeenCalled();
  await expect(f.workerPool.query("select public.community_live_control_room($1,null)", [slug])).rejects.toMatchObject({ code: "42501" });
  await expect(withUser(db, reader, async (tx) => {
    await tx.execute(sql`select set_config('app.live_community',${club},true),set_config('app.community_definer_tenant',${tenant},true)`);
    return (await tx.execute(sql`select public.community_live_control_room(${slug},null) as result`)).rows;
  })).resolves.toEqual([{ result: null }]);
});

it("dismisses reports without changing the comment, for hosts only", async () => {
  const event = await live();
  let comment = (await postLiveComment(db, author, slug, event.id, compose("Synthetic reported but fine"))).comment;
  if (comment.state === "held") comment = (await moderateLiveComment(db, mod, slug, event.id, comment.id, { action: "approve", rev: comment.rev })).comment;
  expect(comment.state).toBe("visible");
  expect(await reportLiveComment(db, reader, slug, event.id, comment.id, { reason: "other" })).toEqual({ reported: true });
  const dismiss = (user: string) => moderateLiveComment(db, user, slug, event.id, comment.id, { action: "dismiss", rev: comment.rev });
  await expect(dismiss(reader)).rejects.toMatchObject({ status: 404 });
  await expect(moderateLiveComment(db, mod, slug, event.id, comment.id, { action: "dismiss", rev: String(Number(comment.rev) + 1) }))
    .rejects.toMatchObject({ status: 409 });
  expect((await dismiss(mod)).comment).toMatchObject({ id: comment.id, rev: comment.rev, state: "visible" });
  expect((await f.admin.query("select status,decided_by from community_reports where target_id=$1", [comment.id])).rows)
    .toEqual([{ status: "dismissed", decided_by: mod }]);
  expect((await f.admin.query("select action,target_type from community_moderation_actions where target_id=$1", [comment.id])).rows)
    .toContainEqual({ action: "report_dismiss", target_type: "live_comment" });
  expect((await dismiss(mod)).comment).toMatchObject({ rev: comment.rev, state: "visible" });
  expect((await f.admin.query("select count(*)::int as n from community_moderation_actions where target_id=$1 and action='report_dismiss'", [comment.id])).rows)
    .toEqual([{ n: 1 }]);
  expect((await listLiveComments(db, reader, slug, event.id)).comments).toContainEqual(expect.objectContaining({ id: comment.id, state: "visible" }));
});

it("holds a member's next comment until one is visible, and keeps hosts off their own and higher-ranked comments", async () => {
  await f.admin.query("update communities set hold_first_posts=true where id=$1", [club]);
  try {
    const event = await live();
    const age = () => f.admin.query("update community_live_comments set created_at=now()-interval '11 minutes'");
    await f.admin.query("delete from community_live_comments where author_id=$1", [reader]);
    const first = (await postLiveComment(db, reader, slug, event.id, compose("Synthetic first try"))).comment;
    expect(first).toMatchObject({ state: "held" });
    await moderateLiveComment(db, mod, slug, event.id, first.id, { action: "delete", rev: first.rev });
    await age();
    const second = (await postLiveComment(db, reader, slug, event.id, compose("Synthetic second try"))).comment;
    expect(second).toMatchObject({ state: "held" });
    const approved = (await moderateLiveComment(db, mod, slug, event.id, second.id, { action: "approve", rev: second.rev })).comment;
    await age();
    expect((await postLiveComment(db, reader, slug, event.id, compose("Synthetic third try"))).comment).toMatchObject({ state: "visible" });
    expect((await f.admin.query("select subject_user_id from community_moderation_actions where target_id=$1 order by created_at", [second.id])).rows)
      .toEqual([{ subject_user_id: reader }]);
    expect(approved.state).toBe("visible");
  } finally {
    await f.admin.query("update communities set hold_first_posts=false where id=$1", [club]);
  }

  const held = await live("held");
  const own = (await postLiveComment(db, mod, slug, held.id, compose("Synthetic host comment"))).comment;
  expect(own).toMatchObject({ state: "held" });
  await expect(moderateLiveComment(db, mod, slug, held.id, own.id, { action: "approve", rev: own.rev })).rejects.toMatchObject({ status: 403 });
  const ownerComment = (await postLiveComment(db, owner, slug, held.id, compose("Synthetic owner comment"))).comment;
  const shown = (await moderateLiveComment(db, mod, slug, held.id, ownerComment.id, { action: "approve", rev: ownerComment.rev })).comment;
  for (const action of ["hold", "hide", "delete"]) {
    await expect(moderateLiveComment(db, mod, slug, held.id, ownerComment.id, { action, rev: shown.rev })).rejects.toMatchObject({ status: 403 });
  }
  expect((await moderateLiveComment(db, owner, slug, held.id, own.id, { action: "approve", rev: own.rev })).comment).toMatchObject({ state: "visible" });
});

it("keeps equal ranks, restores and other hosts' pins to higher ranks, and spares hosts the shared poll cap", async () => {
  await f.admin.query("update communities set hold_first_posts=true where id=$1", [club]);
  try {
    const event = await live();
    await f.admin.query("delete from community_live_comments where author_id=$1", [reader]);
    const first = (await postLiveComment(db, reader, slug, event.id, compose("Synthetic hidden first"))).comment;
    const shown = (await moderateLiveComment(db, mod, slug, event.id, first.id, { action: "approve", rev: first.rev })).comment;
    const hidden = (await moderateLiveComment(db, owner, slug, event.id, first.id, { action: "hide", rev: shown.rev })).comment;
    await f.admin.query("update community_live_comments set created_at=now()-interval '11 minutes'");
    expect((await postLiveComment(db, reader, slug, event.id, compose("Synthetic after hidden"))).comment).toMatchObject({ state: "held" });
    await expect(moderateLiveComment(db, mod, slug, event.id, first.id, { action: "approve", rev: hidden.rev })).rejects.toMatchObject({ status: 403 });
    expect((await moderateLiveComment(db, admin, slug, event.id, first.id, { action: "approve", rev: hidden.rev })).comment).toMatchObject({ state: "visible" });
  } finally {
    await f.admin.query("update communities set hold_first_posts=false where id=$1", [club]);
  }

  const event = await live();
  await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [club, author]);
  try {
    const peer = (await postLiveComment(db, author, slug, event.id, compose("Synthetic peer moderator"))).comment;
    for (const action of ["hold", "hide", "delete"]) {
      await expect(moderateLiveComment(db, mod, slug, event.id, peer.id, { action, rev: peer.rev })).rejects.toMatchObject({ status: 403 });
    }
    const ownerPost = (await postLiveComment(db, owner, slug, event.id, compose("Synthetic owner pin"))).comment;
    const pinned = (await moderateLiveComment(db, owner, slug, event.id, ownerPost.id, { action: "pin", rev: ownerPost.rev })).comment;
    await expect(moderateLiveComment(db, mod, slug, event.id, peer.id, { action: "pin", rev: peer.rev })).rejects.toMatchObject({ status: 403 });
    await expect(moderateLiveComment(db, mod, slug, event.id, ownerPost.id, { action: "unpin", rev: pinned.rev })).rejects.toMatchObject({ status: 403 });
    expect((await moderateLiveComment(db, owner, slug, event.id, ownerPost.id, { action: "unpin", rev: pinned.rev })).comment).toMatchObject({ pinnedAt: null });
  } finally {
    await f.admin.query("update community_memberships set role='member' where community_id=$1 and user_id=$2", [club, author]);
  }

  const key = `live-comments:${createHash("sha256").update(club).digest("hex")}`;
  await f.admin.query(`insert into rate_limits(id,key,count,last_request) values (gen_random_uuid()::text,$1,6001,$2)
    on conflict (key) do update set count=6001,last_request=$2`, [key, Date.now()]);
  try {
    await expect(listLiveComments(db, reader, slug, event.id)).rejects.toMatchObject({ status: 429 });
    expect((await listLiveComments(db, mod, slug, event.id, "0", true)).eventState).toBe("live");
  } finally {
    await f.admin.query("delete from rate_limits where key=$1", [key]);
  }
});

it("notifies each eligible member once and excludes live notices from community email", async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "enabled");
  const provider = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected network in Live notice test"));
  const address = "synthetic-live-notices";
  const community = await createPublished(owner, tenant, address);
  for (const user of [author, reader, mod]) await join(user, address);
  await f.admin.query("update community_memberships set status='banned' where community_id=$1 and user_id=$2", [community, mod]);
  await f.admin.query("insert into notification_area_preferences(tenant_id,user_id,area,enabled) values($1,$2,'communities',false)", [tenant, reader]);
  const input = { title: "Synthetic live notice", videoUrl: "https://youtu.be/Synthetic01", scheduledStart: new Date().toISOString() };
  const event = await saveLiveEvent(db, owner, address, null, { ...input, state: "scheduled", version: 0 });
  const act = (action: string, version: number) =>
    actInLiveControlRoom(db, owner, address, event.id, { kind: "event", action, version });
  const notices = async () => (await f.admin.query(
    "select recipient_id, detail from community_notifications where community_id=$1 and target_id=$2 and kind='live' order by recipient_id",
    [community, event.id],
  )).rows;
  try {
    expect(await notices()).toEqual([]);
    await act("start", event.version);
    expect(await notices()).toEqual([author].map((user) => ({
      recipient_id: user, detail: { eventId: event.id, title: input.title },
    })));
    expect((await listNotifications(db, author, address)).items).toContainEqual(
      expect.objectContaining({ kind: "live", targetType: "live", detail: { eventId: event.id, title: input.title } }),
    );
    expect((await listNotifications(db, reader, address)).items).toEqual([]);

    await f.admin.query("update notification_area_preferences set enabled=true where tenant_id=$1 and user_id=$2", [tenant, reader]);
    await act("end", 2);
    await expect(act("start", 3)).rejects.toMatchObject({ status: 409 });
    expect((await notices()).map((n) => n.recipient_id)).toEqual([author]);

    await f.admin.query(`update community_memberships set email_frequency='daily',email_digest_cursor=now()-interval '2 days'
      where community_id=$1 and user_id=$2`, [community, author]);
    await f.admin.query("update community_notifications set updated_at=now()-interval '2 minutes' where community_id=$1 and kind='live'", [community]);
    await f.workerPool.query("select public.community_email_enqueue(100)");
    expect((await f.admin.query("select id from community_email_deliveries where community_id=$1", [community])).rows).toEqual([]);
    // A pre-existing digest window must exclude the notice again at claim time.
    await f.admin.query(`insert into community_email_deliveries
      (tenant_id,community_id,recipient_id,kind,window_start,window_end,idempotency_key)
      values($1,$2,$3,'digest',now()-interval '2 days',now(),'synthetic-live-digest')`, [tenant, community, author]);
    const { rows: [{ result }] } = await f.workerPool.query("select public.community_email_claim(100) as result");
    expect(result.jobs).toEqual([]);
    expect(provider).not.toHaveBeenCalled();
  } finally { provider.mockRestore(); }
});

it("counts distinct current member heartbeats for owners and admins and purges stale rows", async () => {
  vi.stubEnv("HARVEST_COMMUNITY_LIVE_CONTROL_ROOM", "enabled");
  const address = "synthetic-live-viewers", community = await createPublished(owner, tenant, address);
  for (const user of [author, reader, mod]) await join(user, address);
  await f.admin.query("update community_memberships set status='banned' where community_id=$1 and user_id=$2", [community, mod]);
  await f.admin.query("update community_memberships set role='moderator' where community_id=$1 and user_id=$2", [community, reader]);
  const event = await live("open", address);
  const foreignEvent = await live("open", foreignSlug, outside);
  const heartbeat = (user: string, target = address, id = event.id) => recordLiveHeartbeat(db, user, target, id);
  const selected = async (user = owner) => (await getLiveControlRoom(db, user, address, event.id)).selectedEvent;
  expect(await selected()).toMatchObject({ viewerCount: 0 });
  for (const user of [mod, admin, outside]) await expect(heartbeat(user)).rejects.toMatchObject({ status: 404 });
  await expect(heartbeat(author, address, foreignEvent.id)).rejects.toMatchObject({ status: 404 });
  await expect(getLiveControlRoom(db, owner, foreignSlug, foreignEvent.id)).rejects.toMatchObject({ status: 404 });

  const burst = await Promise.all([heartbeat(author), heartbeat(author), heartbeat(author)]);
  expect(burst.filter(({ recorded }) => recorded)).toHaveLength(1);
  expect(await selected()).toMatchObject({ viewerCount: 1 });
  expect(await heartbeat(reader)).toEqual({ recorded: true });
  expect(await selected(admin)).toMatchObject({ viewerCount: 2 });
  expect(await selected(reader)).not.toHaveProperty("viewerCount");
  expect((await listLiveEvents(db, author, address, event.id))[0]).not.toHaveProperty("viewerCount");

  await withUser(db, author, async (tx) => {
    await tx.execute(sql`select set_config('app.live_heartbeat_purge','caller-scope',true)`);
    for (const [id, recorded] of [[event.id, false], [foreignEvent.id, null]] as const) {
      expect((await tx.execute(sql`select public.community_live_heartbeat(${address},${id}::uuid) as recorded`)).rows)
        .toEqual([{ recorded }]);
      expect((await tx.execute(sql`select current_setting('app.live_heartbeat_purge') as scope, current_setting('app.user_id') as actor`)).rows)
        .toEqual([{ scope: "caller-scope", actor: author }]);
    }
  });

  const ageHeartbeat = (user: string, age: string) => f.admin.query(
    "update community_live_heartbeats set seen_at=now()-$3::interval where event_id=$1 and user_id=$2", [event.id, user, age],
  );
  await f.admin.query("update community_live_events set started_at=now()-interval '20 minutes' where id=$1", [event.id]);
  await ageHeartbeat(author, "31 seconds");
  expect(await heartbeat(author)).toEqual({ recorded: true });
  await ageHeartbeat(author, "61 seconds");
  expect(await selected()).toMatchObject({ viewerCount: 1 });

  await ageHeartbeat(author, "11 minutes");
  await expect(f.pool.query("select public.community_live_purge_heartbeats()")).rejects.toMatchObject({ code: "42501" });
  expect((await f.workerPool.query("select public.community_live_purge_heartbeats() as removed")).rows).toEqual([{ removed: 1 }]);
  expect((await f.admin.query("select user_id from community_live_heartbeats where event_id=$1", [event.id])).rows).toEqual([{ user_id: reader }]);
  await expect(f.pool.query("select * from community_live_heartbeats")).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select * from community_live_heartbeats")).rejects.toMatchObject({ code: "42501" });

  await actInLiveControlRoom(db, owner, address, event.id, { kind: "event", action: "end", version: event.version });
  expect(await selected()).not.toHaveProperty("viewerCount");
  await expect(heartbeat(reader)).rejects.toMatchObject({ status: 404 });
  // An ended stream cannot start again (founder decision, 10 Dec 2026); a removed member's last-seen time goes with the membership.
  await expect(actInLiveControlRoom(db, owner, address, event.id, { kind: "event", action: "start", version: event.version + 1 })).rejects.toMatchObject({ status: 409 });
  await f.admin.query("delete from community_memberships where community_id=$1 and user_id=$2", [community, reader]);
  expect((await f.admin.query("select user_id from community_live_heartbeats where event_id=$1", [event.id])).rows).toEqual([]);
});
