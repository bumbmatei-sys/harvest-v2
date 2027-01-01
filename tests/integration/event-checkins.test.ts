import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as list, POST as apply } from "../../src/app/api/workspaces/[tenantId]/events/[eventId]/check-ins/route";
import { POST as going } from "../../src/app/api/workspaces/[tenantId]/events/[eventId]/check-ins/going/route";
import { GET as pass } from "../../src/app/api/workspaces/[tenantId]/events/[eventId]/pass/route";
import * as schema from "../../src/db/schema";
import { createCommunity } from "../../src/server/communities";
import { eventRoster, rsvpEvent, saveEvent, setEventPlacement, transitionEvent } from "../../src/server/events";
import { AccessError } from "../../src/server/permissions";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

const origin = "https://app.example.invalid";
const owner = "owner", admin = "admin", member = "legacy-member", visitor = randomUUID(), outsider = "outsider";
const deniedRoles = ["member", "viewer", "collaborator", "guest", "campaign_guest"] as const;
const email = (user: string) => `${user}@example.invalid`;
const when = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let routeDb: typeof fixture.db;
let tenantId: string, foreign: string, communityId: string;

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async (original) => ({ ...await original<typeof import("../../src/db/client")>(), getDb: () => routeDb }));
vi.mock("@/server/http", async (original) => ({
  ...await original<typeof import("../../src/server/http")>(),
  verifiedUser: async (request: Request) => {
    const actor = request.headers.get("x-test-user");
    if (!actor) throw new AccessError(401, "Sign in");
    return actor;
  },
}));

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("HARVEST_EVENT_CHECKINS", "1");
  fixture = await testDatabase({ migrationOwner: true });
  routeDb = fixture.db;
  const people = [owner, admin, member, visitor, outsider, ...deniedRoles.filter(role => role !== "member")];
  await fixture.db.insert(schema.users).values(people.map(id => ({
    id, name: id === member ? "Sample Member" : id === visitor ? "Sample Visitor" : id,
    email: email(id), emailVerified: true,
  })));
  tenantId = (await createWorkspace(fixture.db, owner, "Synthetic check-in ministry", "church")).tenantId;
  foreign = (await createWorkspace(fixture.db, outsider, "Other synthetic ministry", "church")).tenantId;
  await putMember(fixture.db, owner, tenantId, email(admin), "admin");
  await putMember(fixture.db, owner, tenantId, email(member), "member");
  await putMember(fixture.db, owner, tenantId, email("viewer"), "viewer");
  await fixture.admin.query(`insert into workspace_members(tenant_id,user_id,role_id)
    values ($1,'collaborator','collaborator'),($1,'guest','guest'),($1,'campaign_guest','campaign_guest')`, [tenantId]);
  await fixture.admin.query(`insert into workspace_member_access (tenant_id,user_id,area,level,granted_by)
    values ($1,'collaborator','communities','manage',$2)`, [tenantId, owner]);
  communityId = (await createCommunity(fixture.db, owner, tenantId, { name: "Synthetic group", slug: "checkin-synthetic" })).id;
  await fixture.admin.query("update communities set status = 'published' where id = $1", [communityId]);
  for (const user of [member, visitor]) {
    await fixture.admin.query("insert into community_memberships(tenant_id,community_id,user_id,status) values($1,$2,$3,'active')",
      [tenantId, communityId, user]);
    await fixture.admin.query(`insert into entitlements(tenant_id,id,user_id,resource_type,resource_id,source)
      values($1,gen_random_uuid(),$2,'community',$3,'admin_grant')`, [tenantId, user, communityId]);
  }
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await fixture?.close(); });

async function create(startsAt = when(30), endsAt = when(60), published = true) {
  const id = randomUUID();
  await saveEvent(fixture.db, owner, tenantId, id, {
    version: 0, title: "Synthetic event", timeZone: "UTC", startsAt, endsAt,
  });
  await setEventPlacement(fixture.db, owner, tenantId, id, communityId, true);
  if (published) {
    await transitionEvent(fixture.db, owner, tenantId, id, { action: "publish", version: 1 });
    await rsvpEvent(fixture.db, member, tenantId, id, { state: "going", expectedVersion: 0 });
    await rsvpEvent(fixture.db, visitor, tenantId, id, { state: "maybe", expectedVersion: 0 });
  }
  return id;
}

async function call(handler: typeof list, eventId: string, actor: string, {
  workspace = tenantId, path = "check-ins", search = "", body, requestOrigin = origin,
}: { workspace?: string; path?: string; search?: string; body?: unknown; requestOrigin?: string } = {}) {
  const url = `${origin}/api/workspaces/${workspace}/events/${eventId}/${path}${search}`;
  const response = await handler(new Request(url, {
    method: body === undefined ? "GET" : "POST", headers: {
      origin: requestOrigin, "content-type": "application/json", "x-test-user": actor,
    }, body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve({ tenantId: workspace, eventId }) });
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.headers.get("Content-Type")).toContain("application/json");
  return { status: response.status, body: await response.json(), retryAfter: response.headers.get("Retry-After") };
}
/** Only someone who is going is checked in: the visitor, who first answered "maybe", says they are coming. */
const comes = (id: string) => rsvpEvent(fixture.db, visitor, tenantId, id, { state: "going", expectedVersion: 1 });
const tap = (userId: string, baseVersion = 0) => ({
  clientActionId: randomUUID(), action: "check_in", baseVersion, occurredAt: when(0), userId,
});
const qr = (passToken: string, baseVersion = 0) => ({
  clientActionId: randomUUID(), action: "check_in", baseVersion, occurredAt: when(0), passToken,
});
const getPass = (id: string, actor: string, search = "") => call(pass, id, actor, { path: "pass", search });

it("matches roster access for all workspace roles and isolates ministries", async () => {
  const id = await create();
  for (const actor of [owner, admin]) {
    expect(await call(list, id, actor)).toMatchObject({ status: 200, body: {
      items: expect.arrayContaining([expect.objectContaining({ name: "Sample Member", version: 0, checkedIn: false, method: null })]),
      counts: { checkedIn: 0, going: 1 }, nextCursor: null,
    } });
    expect(await eventRoster(fixture.db, actor, tenantId, id, null)).toHaveLength(2);
  }
  // A collaborator with Communities at manage is an event manager (events_is_manager, 0219): the roster and check-in share that rule.
  expect(await eventRoster(fixture.db, "collaborator", tenantId, id, null)).toHaveLength(2);
  expect(await call(list, id, "collaborator")).toMatchObject({ status: 200 });
  // "Maybe" is not going: the server refuses the check-in until they are.
  expect(await call(apply, id, "collaborator", { body: tap(visitor) })).toMatchObject({ status: 422, body: { error: "not_signed_up" } });
  await comes(id);
  expect(await call(apply, id, "collaborator", { body: tap(visitor) })).toMatchObject({ status: 200 });
  for (const actor of [...deniedRoles.filter(role => role !== "collaborator").map(role => role === "member" ? member : role), visitor, outsider]) {
    await expect(eventRoster(fixture.db, actor, tenantId, id, null)).rejects.toMatchObject({ status: 404 });
    expect(await call(list, id, actor)).toMatchObject({ status: 404 });
    expect(await call(apply, id, actor, { body: tap(visitor) })).toMatchObject({ status: 404 });
  }
  expect(await call(list, id, outsider, { workspace: foreign })).toMatchObject({ status: 404 });
  expect(await call(apply, id, outsider, { workspace: foreign, body: tap(visitor) })).toMatchObject({ status: 404 });
  expect(await call(apply, id, owner, { requestOrigin: "https://other.example.invalid", body: tap(visitor) })).toMatchObject({ status: 403 });
  vi.stubEnv("HARVEST_EVENT_CHECKINS", "");
  try { expect(await call(list, id, owner)).toMatchObject({ status: 404 }); }
  finally { vi.stubEnv("HARVEST_EVENT_CHECKINS", "1"); }
});

it("pages stable UUID roster records and applies a literal case-insensitive name filter", async () => {
  const id = await create();
  await fixture.admin.query(`with accounts as (
    insert into users (id,name,email)
      select 'paging-' || n, 'Roster ' || n || ' %', 'paging-' || n || '@example.invalid'
      from generate_series(1,101) n returning id
    )
    insert into event_rsvps (tenant_id,event_id,user_id,state,sources)
      select $1,$2,id,'not_going','{}' from accounts`, [tenantId, id]);
  const first = await call(list, id, owner);
  expect(first.body.items).toHaveLength(100);
  expect(first.body.nextCursor).toBeTypeOf("string");
  const second = await call(list, id, owner, { search: `?after=${first.body.nextCursor}` });
  expect(second.body.items).toHaveLength(3);
  expect(second.body.nextCursor).toBeNull();
  const ids = [...first.body.items, ...second.body.items].map(item => item.userId);
  expect(new Set(ids).size).toBe(103);
  const filtered = await call(list, id, admin, { search: "?q=roster%201%20%25" });
  expect(filtered.body.items).toEqual([expect.objectContaining({ name: "Roster 1 %" })]);
  expect(filtered.body.counts).toEqual({ checkedIn: 0, going: 1 });
  expect(await call(list, id, admin, { search: "?after=invalid" })).toMatchObject({ status: 400 });
});

it("identifies replay across staff, returns the original record after undo, and audits only IDs", async () => {
  const start = when(30);
  const id = await create(start);
  const roster = await call(list, id, owner, { search: "?q=sample%20member" });
  const userId = roster.body.items[0].userId;
  expect(userId).toMatch(/^[a-f0-9-]{36}$/);
  const input = { ...tap(userId), occurredAt: when(-24 * 60) };
  const applied = await call(apply, id, owner, { body: input });
  const record = { userId, name: "Sample Member", rsvp: "going", method: "tap", checkedIn: true, checkedInAt: expect.any(String), version: 1 };
  expect(applied).toMatchObject({ status: 200, body: { status: "applied", record } });
  expect(await call(apply, id, admin, { body: { ...input, userId: visitor } })).toMatchObject({ status: 422, body: { error: "action_id_reused" } });
  const stale = { ...tap(userId), action: "undo" };
  expect(await call(apply, id, admin, { body: stale })).toMatchObject({ status: 409, body: {
    status: "conflict", current: record, attempted: { action: stale.action, occurredAt: stale.occurredAt },
  } });
  expect((await fixture.admin.query(`select occurred_at, checked_in_at, checked_in_by from event_rsvps
    where event_id=$1 and user_id=$2`, [id, member])).rows[0]).toEqual({
    occurred_at: new Date(new Date(start).valueOf() - 12 * 60 * 60_000),
    checked_in_at: new Date(applied.body.record.checkedInAt), checked_in_by: owner,
  });
  expect((await fixture.admin.query("select count(*)::int from event_checkin_actions where event_id=$1", [id])).rows[0].count).toBe(1);

  const undo = { ...stale, baseVersion: 1, occurredAt: when(24 * 60) };
  expect(await call(apply, id, admin, { body: undo })).toMatchObject({ status: 200, body: {
    status: "applied", record: { ...record, version: 2, checkedIn: false, method: null, checkedInAt: null },
  } });
  const saved = (await fixture.admin.query(`select occurred_at, checkin_undone_at, checked_in_by from event_rsvps
    where event_id=$1 and user_id=$2`, [id, member])).rows[0];
  expect(saved).toEqual({ occurred_at: saved.checkin_undone_at, checkin_undone_at: expect.any(Date), checked_in_by: admin });
  expect(await call(apply, id, admin, { body: input })).toMatchObject({ status: 200, body: { status: "replayed", record: applied.body.record } });
  expect((await call(list, id, owner)).body.counts).toEqual({ going: 1, checkedIn: 0 });
  const audits = (await fixture.admin.query(`select action,metadata from audit_logs where target_id=$1
    and action like 'events.checkin.%' order by created_at`, [id])).rows;
  expect(audits).toEqual([
    { action: "events.checkin.apply", metadata: { userId, clientActionId: input.clientActionId } },
    { action: "events.checkin.conflict", metadata: { userId, clientActionId: stale.clientActionId } },
    { action: "events.checkin.undo", metadata: { userId, clientActionId: undo.clientActionId } },
    { action: "events.checkin.replay", metadata: { userId, clientActionId: input.clientActionId } },
  ]);
});

it("applies concurrent duplicate check-ins and competing undos exactly once", async () => {
  const id = await create();
  const userId = (await call(list, id, owner, { search: "?q=member" })).body.items[0].userId;
  const pool = new Pool({ connectionString: fixture.appURL, max: 4 });
  routeDb = drizzle(pool, { schema });
  try {
    const body = tap(userId);
    const checkins = await Promise.all([owner, admin, owner, admin].map(actor => call(apply, id, actor, { body })));
    expect(checkins.map(result => result.status)).toEqual([200, 200, 200, 200]);
    expect(checkins.map(result => result.body.status).sort()).toEqual(["applied", "replayed", "replayed", "replayed"]);
    const record = checkins.find(result => result.body.status === "applied")!.body.record;
    expect(record).toMatchObject({ userId, checkedIn: true, version: 1 });
    for (const result of checkins) expect(result.body.record).toEqual(record);

    const undos = await Promise.all([owner, admin].map(actor => call(apply, id, actor, {
      body: { ...tap(userId, record.version), action: "undo" },
    })));
    const undone = { ...record, checkedIn: false, checkedInAt: null, method: null, version: 2 };
    expect(undos).toEqual(expect.arrayContaining([
      expect.objectContaining({ status: 200, body: { status: "applied", record: undone } }),
      expect.objectContaining({ status: 409, body: {
        status: "conflict", current: undone, attempted: { action: "undo", occurredAt: expect.any(String) },
      } }),
    ]));
    expect((await fixture.admin.query(`select checkin_version, checked_in_at from event_rsvps
      where event_id = $1 and user_id = $2`, [id, member])).rows).toEqual([{ checkin_version: 2, checked_in_at: null }]);
    expect((await fixture.admin.query("select count(*)::int from event_checkin_actions where event_id = $1", [id])).rows[0].count).toBe(2);
  } finally {
    routeDb = fixture.db;
    await pool.end();
  }
});

it("requires a strict body and rejects stale versions after an RSVP cancellation", async () => {
  const id = await create();
  const userId = (await call(list, id, owner, { search: "?q=member" })).body.items[0].userId;
  for (const body of [
    { ...tap(userId), passToken: "extra" }, { ...tap(userId), extra: true }, { ...tap(userId), userId: undefined },
    tap("legacy-id"), { ...tap(userId), baseVersion: -1 }, { ...tap(userId), occurredAt: "yesterday" },
  ]) expect(await call(apply, id, owner, { body })).toMatchObject({ status: 400 });
  expect(await call(apply, id, owner, { body: tap(randomUUID()) })).toMatchObject({ status: 422, body: { error: "not_signed_up" } });
  await rsvpEvent(fixture.db, member, tenantId, id, { state: "not_going", expectedVersion: 1 });
  expect(await call(apply, id, owner, { body: tap(userId) })).toMatchObject({
    status: 409, body: { current: { userId, rsvp: "not_going", checkedIn: false, version: 1 } },
  });
  expect(await call(apply, id, owner, { body: tap(userId, 1) })).toMatchObject({ status: 422, body: { error: "not_signed_up" } });
  expect((await fixture.admin.query("select count(*)::int from event_checkin_actions where event_id=$1", [id])).rows[0].count).toBe(0);
});

it("issues only the caller's Going pass and verifies its signature, event, expiry, and RSVP", async () => {
  const end = when(75);
  const id = await create(undefined, end), other = await create();
  const issued = await getPass(id, member);
  expect(issued).toMatchObject({ status: 200, body: { token: expect.any(String),
    expiresAt: new Date(new Date(end).valueOf() + 12 * 60 * 60_000).toISOString(),
  } });
  for (const actor of [owner, admin, outsider, visitor, ""]) {
    expect(await getPass(id, actor, `?userId=${encodeURIComponent(member)}`)).toMatchObject({ status: actor ? 404 : 401 });
  }
  expect(await getPass(id, member, `?userId=${visitor}`)).toEqual(issued);
  const token: string = issued.body.token;
  expect(token).not.toContain(member);
  expect(await call(apply, other, admin, { body: qr(token) })).toMatchObject({ status: 422, body: { error: "pass_invalid" } });
  const forged = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
  for (const invalid of [forged, "\0", "\ud800", "x".repeat(513)]) {
    expect(await call(apply, id, admin, { body: qr(invalid) })).toMatchObject({ status: 422, body: { error: "pass_invalid" } });
  }

  const claims = token.split(".");
  const expiredClaims = [claims[0], claims[1], Date.now() - 60_000].join(".");
  const client = await fixture.admin.connect();
  let expired: string;
  try {
    await client.query("begin");
    await client.query("select set_config('app.checkin_event',$1,true)", [id]);
    const { rows } = await client.query("select public.event_pass_signature($1,$2,$3) as signature", [tenantId, id, expiredClaims]);
    expired = `${expiredClaims}.${rows[0].signature}`;
  } finally { await client.query("rollback"); client.release(); }
  expect(await call(apply, id, admin, { body: qr(expired) })).toMatchObject({ status: 422, body: { error: "pass_expired" } });
  expect(await call(apply, id, admin, { body: qr(token) })).toMatchObject({ status: 200,
    body: { status: "applied", record: { name: "Sample Member", method: "qr", version: 1 } },
  });
  await rsvpEvent(fixture.db, member, tenantId, id, { state: "maybe", expectedVersion: 1 });
  expect(await getPass(id, member)).toMatchObject({ status: 404 });
  expect(await call(apply, id, admin, { body: qr(token, 1) })).toMatchObject({ status: 422, body: { error: "pass_invalid" } });
});

it("enforces the window and published status and lets a valid UUID round trip", async () => {
  const early = await create(when(13 * 60), when(14 * 60));
  const recent = await create();
  const late = await create();
  const draft = await create(undefined, undefined, false);
  await comes(recent);
  await fixture.admin.query("update events set starts_at=now()-interval '14 hours', ends_at=now()-interval '13 hours' where id=$1", [late]);
  await fixture.admin.query("update events set starts_at=now()-interval '2 hours', ends_at=now()-interval '1 hour' where id=$1", [recent]);
  for (const event of [early, late, draft]) {
    expect(await call(apply, event, owner, { body: tap(visitor) })).toMatchObject({ status: 422, body: { error: "event_not_open" } });
  }
  expect(await call(apply, recent, owner, { body: tap(visitor) })).toMatchObject({ status: 200,
    body: { status: "applied", record: { userId: visitor, checkedIn: true, method: "tap" } },
  });
});

it("limits 120 submissions in a rolling minute per staff member per event", async () => {
  const id = await create(), other = await create();
  await comes(id); await comes(other);
  const action = tap(visitor);
  expect(await call(apply, id, admin, { body: action })).toMatchObject({ status: 200 });
  for (let i = 1; i < 120; i++) expect(await call(apply, id, admin, { body: action })).toMatchObject({ status: 200 });
  const limited = await call(apply, id, admin, { body: action });
  expect(limited.status).toBe(429);
  expect(Number(limited.retryAfter)).toBeGreaterThan(0);
  expect(Number(limited.retryAfter)).toBeLessThanOrEqual(60);
  expect(await call(apply, id, owner, { body: action })).toMatchObject({ status: 200 });
  expect(await call(apply, other, admin, { body: action })).toMatchObject({ status: 200 });
  await fixture.admin.query(`update event_checkin_limits set requests = array[now()-interval '61 seconds']
    where (tenant_id,event_id,staff_id)=($1,$2,$3)`, [tenantId, id, admin]);
  expect(await call(apply, id, admin, { body: action })).toMatchObject({ status: 200 });
});

it("restores definer settings, protects its tables, and purges only expired action replays", async () => {
  const id = await create();
  await comes(id);
  const client = await fixture.pool.connect();
  try {
    await client.query("begin");
    const flags = [owner, foreign, foreign, randomUUID()];
    await client.query(`select set_config('app.user_id',$1,true), set_config('app.events_tenant',$2,true),
      set_config('app.community_definer_tenant',$3,true), set_config('app.checkin_event',$4,true)`, flags);
    for (const eventId of [id, randomUUID()]) {
      await client.query("select public.event_checkin_operate($1,$2,'list','{}')", [tenantId, eventId]);
      expect((await client.query(`select array[current_setting('app.user_id'), current_setting('app.events_tenant'),
        current_setting('app.community_definer_tenant'), current_setting('app.checkin_event')] as flags`)).rows[0].flags).toEqual(flags);
    }
    await expect(client.query("select secret from public.event_pass_signing_key")).rejects.toMatchObject({ code: "42501" });
  } finally { await client.query("rollback"); client.release(); }
  await expect(fixture.pool.query("select * from public.event_checkin_actions")).rejects.toMatchObject({ code: "42501" });

  const action = tap(visitor);
  expect(await call(apply, id, owner, { body: action })).toMatchObject({ status: 200 });
  expect(await call(apply, id, owner, { body: { ...tap(visitor, 1), action: "undo" } })).toMatchObject({ status: 200 });
  await fixture.admin.query(`update event_checkin_actions set created_at=now()-interval '91 days'
    where client_action_id=$1 and event_id=$2`, [action.clientActionId, id]);
  const result = await fixture.workerPool.query("select public.retention_run_rule('event_checkin_actions') as result");
  expect(result.rows[0].result).toMatchObject({ deleted: 1, errorCode: null });
  expect((await fixture.admin.query("select count(*)::int from event_checkin_actions where event_id=$1", [id])).rows[0].count).toBe(1);
  expect(await call(apply, id, owner, { body: action })).toMatchObject({ status: 409, body: {
    current: { checkedIn: false, version: 2 },
  } });
});

it("lists public guests by name, never as lapsed, puts those going first, and marks someone as going at the door", async () => {
  const id = await create();
  await fixture.admin.query(`insert into users (id,name,email) values ('public-guest','Grace Guest','public-guest@example.invalid'), ('nameless','', 'nameless@example.invalid')`);
  await fixture.admin.query(`insert into event_rsvps (tenant_id,event_id,user_id,state,sources)
    values ($1,$2,'public-guest','going','{"public":{"epoch":"public","until":null}}'), ($1,$2,'nameless','not_going','{"public":{"epoch":"public","until":null}}')`, [tenantId, id]);
  const roster = async () => Object.fromEntries((await eventRoster(fixture.db, owner, tenantId, id, null)).map((entry) => [entry.userId, [entry.name, entry.state, entry.eligible]]));
  expect(await roster()).toMatchObject({ "public-guest": ["Grace Guest", "going", true], nameless: ["", "not_going", true], [member]: ["Sample Member", "going", true] });

  const listed = (await call(list, id, owner)).body;
  expect(listed.items.map((item: { rsvp: string }) => item.rsvp).slice(0, 2)).toEqual(["going", "going"]);
  expect(listed.counts).toEqual({ checkedIn: 0, going: 2 });
  const guest = listed.items.find((item: { name: string }) => item.name === "Grace Guest");
  expect(await call(apply, id, owner, { body: tap(guest.userId) })).toMatchObject({ status: 200, body: { record: { checkedIn: true, eligible: true } } });
  const stranger = listed.items.find((item: { name: string }) => item.name === "");
  expect(await call(apply, id, owner, { body: tap(stranger.userId) })).toMatchObject({ status: 422, body: { error: "not_signed_up" } });
  for (const actor of [member, "viewer", outsider]) expect(await call(going, id, actor, { path: "check-ins/going", body: { userId: stranger.userId } })).toMatchObject({ status: 404 });
  expect(await call(going, id, admin, { path: "check-ins/going", body: { userId: stranger.userId } })).toMatchObject({ status: 200, body: { record: { rsvp: "going" } } });
  expect(await call(apply, id, admin, { body: tap(stranger.userId) })).toMatchObject({ status: 200, body: { record: { checkedIn: true } } });
  expect((await call(list, id, owner)).body.counts).toEqual({ checkedIn: 2, going: 3 });

  // A member who lost access is the one who shows as lapsed, and is neither counted nor checked in.
  const memberRow = listed.items.find((item: { name: string }) => item.name === "Sample Member");
  await fixture.admin.query("update community_memberships set status = 'banned' where tenant_id = $1 and user_id = $2", [tenantId, member]);
  try {
    expect((await roster())[member]).toEqual(["Sample Member", "going", false]);
    expect((await call(list, id, owner)).body.counts).toEqual({ checkedIn: 2, going: 2 });
    expect(await call(apply, id, owner, { body: tap(memberRow.userId) })).toMatchObject({ status: 422, body: { error: "not_signed_up" } });
  } finally { await fixture.admin.query("update community_memberships set status = 'active' where tenant_id = $1 and user_id = $2", [tenantId, member]); }
});

it("marks someone as going only inside the check-in window, so their own answer stands before and after it", async () => {
  const day = 60 * 24;
  const mark = (id: string, userId: string) => call(going, id, owner, { path: "check-ins/going", body: { userId } });
  const id = await create(when(10 * day), when(10 * day + 60));
  const listed = (await call(list, id, owner)).body;
  const maybe = listed.items.find((item: { rsvp: string }) => item.rsvp === "maybe");
  const answer = async () => (await fixture.admin.query("select state from event_rsvps where event_id=$1 and state <> 'going'", [id])).rows.map((row) => row.state);
  // Ten days before: refused, and the list says so.
  expect(listed.open).toBe(false);
  expect(await mark(id, maybe.userId)).toMatchObject({ status: 422, body: { error: "event_not_open" } });
  // Nineteen days after: refused.
  await fixture.admin.query("update events set starts_at=now()-interval '19 days 1 hour', ends_at=now()-interval '19 days' where id=$1", [id]);
  expect((await call(list, id, owner)).body.open).toBe(false);
  expect(await mark(id, maybe.userId)).toMatchObject({ status: 422, body: { error: "event_not_open" } });
  expect(await answer()).toEqual(["maybe"]);
  // Inside: allowed.
  await fixture.admin.query("update events set starts_at=now()+interval '11 hours', ends_at=now()+interval '12 hours' where id=$1", [id]);
  expect((await call(list, id, owner)).body.open).toBe(true);
  expect(await mark(id, maybe.userId)).toMatchObject({ status: 200, body: { record: { rsvp: "going" } } });
  expect(await answer()).toEqual([]);
});


it("keeps a pass valid when Going is pressed again, and answers a repeated mark at the door as done", async () => {
  const id = await create();
  const version = async () => (await fixture.admin.query("select version from event_rsvps where event_id=$1 and user_id=$2", [id, member])).rows[0].version as number;
  const { token } = (await getPass(id, member)).body;
  const before = await version();
  await rsvpEvent(fixture.db, member, tenantId, id, { state: "going", expectedVersion: before });
  expect(await version()).toBe(before);
  expect(await call(apply, id, owner, { body: qr(token) })).toMatchObject({ status: 200, body: { record: { checkedIn: true } } });

  const mark = () => call(going, id, owner, { path: "check-ins/going", body: { userId: visitor } });
  expect(await mark()).toMatchObject({ status: 200, body: { record: { rsvp: "going" } } });
  expect(await mark()).toMatchObject({ status: 200, body: { record: { rsvp: "going" } } });
});
