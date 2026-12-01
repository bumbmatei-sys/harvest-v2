import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { makeAuth } from "../../src/server/auth";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { changeMemberAccess } from "../../src/server/access";
import { ASSISTANT_LIMITS } from "../../src/server/ai/conversations";
import * as collection from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/route";
import * as thread from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/route";
import * as messages from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/messages/route";
import { testDatabase } from "../database";

const mailbox = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => db }));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => auth }));
vi.mock("../../src/server/email", () => ({
  sendSignInCode: async (email: string, otp: string) => { mailbox.set(email, otp); },
}));

type Person = { email: string; id: string; cookie: string; signedInAt: Date };
type Submission = { messageId: string; run: { id: string; status: string } };
const origin = "http://localhost:3000";
const tables = ["ai_conversations", "ai_messages", "ai_message_parts", "ai_runs"] as const;
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool;
let db: ReturnType<typeof drizzle<typeof schema>>;
let auth: ReturnType<typeof makeAuth>;
let alex: Person, sam: Person, revoked: Person, member: Person, viewer: Person, guest: Person, collaborator: Person;
let ministryA: string, ministryB: string;

async function signIn(email: string): Promise<Person> {
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  const result = await auth.handler(new Request(origin + "/api/auth/sign-in/email-otp", {
    method: "POST", headers: { origin, "content-type": "application/json", "x-forwarded-for": "127.0.0.1" },
    body: JSON.stringify({ email, otp: mailbox.get(email) }),
  }));
  expect(result.status).toBe(200);
  const cookie = result.headers.get("set-cookie")?.split(";", 1)[0] ?? "";
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!session) throw new Error("Synthetic sign-in failed");
  return { email, id: session.user.id, cookie, signedInAt: session.session.createdAt };
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  fixture = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: fixture.appURL, max: 6 });
  db = drizzle(pool, { schema });
  auth = makeAuth(db, { baseURL: origin, trustedOrigins: [origin], secret: randomBytes(48).toString("base64url") });
  alex = await signIn("ai-alex@example.invalid");
  sam = await signIn("ai-sam@example.invalid");
  revoked = await signIn("ai-revoked@example.invalid");
  member = await signIn("ai-member@example.invalid");
  viewer = await signIn("ai-viewer@example.invalid");
  guest = await signIn("ai-guest@example.invalid");
  collaborator = await signIn("ai-collaborator@example.invalid");
  ministryA = (await createWorkspace(db, alex.id, "Synthetic ministry A")).tenantId;
  ministryB = (await createWorkspace(db, sam.id, "Synthetic ministry B")).tenantId;
  await putMember(db, alex.id, ministryA, sam.email, "admin");
  await putMember(db, sam.id, ministryB, alex.email, "admin");
  await putMember(db, alex.id, ministryA, revoked.email, "admin");
  await putMember(db, alex.id, ministryA, member.email, "member");
  await putMember(db, alex.id, ministryA, viewer.email, "viewer");
  for (const person of [guest, collaborator]) await putMember(db, alex.id, ministryA, person.email, "member");
  await changeMemberAccess(db, alex.id, ministryA, { userId: guest.id, role: "guest" });
  await changeMemberAccess(db, alex.id, ministryA, { userId: collaborator.id, role: "collaborator", grants: { crm: "manage" } });
});

beforeEach(() => {
  vi.stubEnv("HARVEST_ASSISTANT", "enabled");
});
afterEach(() => {
  vi.stubEnv("HARVEST_ASSISTANT", undefined);
  vi.restoreAllMocks();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await pool?.end();
  await fixture?.close();
});

type Route<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;
function call<P extends { tenantId: string }>(route: Route<P>, params: P, actor?: Person,
  options: { method?: string; body?: unknown; rawBody?: string; query?: string; origin?: string } = {}) {
  const request = new Request("https://untrusted-host.example.invalid/api/workspaces/" + params.tenantId + "/assistant/conversations" + (options.query ?? ""), {
    method: options.method ?? "GET",
    headers: {
      "content-type": "application/json", origin: options.origin ?? origin, cookie: actor?.cookie ?? "",
      // These assertions must have no authority over the verified session.
      "x-harvest-role": "owner", "x-harvest-user-id": alex.id, "x-forwarded-host": "localhost:3000",
    },
    body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  return route(request, { params: Promise.resolve(params) });
}

async function create(actor: Person, tenantId: string, title = "Synthetic thread") {
  const response = await call(collection.POST, { tenantId }, actor, { method: "POST", body: { title } });
  expect(response.status, response.status >= 400 ? await response.clone().text() : undefined).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return { tenantId, conversationId: (await response.json()).id as string };
}

function submit(scope: { tenantId: string; conversationId: string }, actor: Person, submissionId: string, text: string) {
  return call(messages.POST, scope, actor, { method: "POST", body: { submissionId, text } });
}

async function counts(id: string) {
  return (await fixture.admin.query(
    "select (select count(*)::int from ai_conversations where id = $1) as conversations, " +
    "(select count(*)::int from ai_messages where conversation_id = $1) as messages, " +
    "(select count(*)::int from ai_message_parts where conversation_id = $1) as parts, " +
    "(select count(*)::int from ai_runs where conversation_id = $1) as runs", [id])).rows[0];
}

function withSqlScope<T>(actor: string, tenantId: string, work: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>) {
  return db.transaction(async tx => {
    await tx.execute(sql`select set_config('app.user_id', ${actor}, true), set_config('app.tenant_id', ${tenantId}, true)`);
    return work(tx);
  });
}

describe("private conversations via verified sessions and restricted PostgreSQL roles", () => {
  it("binds the actor and ministry for CRUD and leaves no state across ministry navigation", async () => {
    const scope = await create(alex, ministryA);
    const submission = randomUUID();
    const text = "Synthetic private text";
    const sent = await submit(scope, alex, submission, text);
    expect(sent.status).toBe(200);
    const receipt: Submission = await sent.json();
    const renamed = await call(thread.PATCH, scope, alex, { method: "PATCH", body: { title: "Renamed thread" } });
    expect(await renamed.json()).toMatchObject({ title: "Renamed thread" });
    const read = await call(thread.GET, scope, alex);
    expect(await read.json()).toMatchObject({
      conversation: { id: scope.conversationId, title: "Renamed thread" },
      messages: [{ id: receipt.messageId, role: "user", position: 1, parts: [{ position: 1, kind: "text", text }],
        run: { id: receipt.run.id, status: "queued" } }],
    });

    const sameMinistry = await call(collection.GET, { tenantId: ministryA }, sam);
    expect(sameMinistry.status).toBe(200);
    expect(await sameMinistry.json()).toEqual({ conversations: [], nextCursor: null });
    expect((await call(thread.GET, scope, sam)).status).toBe(404);
    expect((await call(thread.PATCH, scope, sam, { method: "PATCH", body: { title: "Intruder" } })).status).toBe(404);
    expect((await call(thread.DELETE, scope, sam, { method: "DELETE" })).status).toBe(404);
    expect((await submit(scope, sam, submission, text)).status).toBe(404);
    const foreignCursor = await call(collection.GET, { tenantId: ministryA }, sam, { query: "?cursor=" + encodeURIComponent("2026-01-01T00:00:00.000000Z~" + scope.conversationId) });
    expect(await foreignCursor.json()).toEqual({ conversations: [], nextCursor: null });
    const otherScope = { ...scope, tenantId: ministryB };
    expect((await call(thread.GET, otherScope, alex)).status).toBe(404);
    expect((await submit(otherScope, alex, submission, text)).status).toBe(404);
    expect(await (await call(collection.GET, { tenantId: ministryB }, alex)).json()).toEqual({ conversations: [], nextCursor: null });
    expect((await call(thread.GET, { ...scope, conversationId: receipt.messageId }, alex)).status).toBe(404);
    expect((await call(collection.GET, { tenantId: ministryB }, revoked)).status).toBe(404);

    const deleted = await call(thread.DELETE, scope, alex, { method: "DELETE" });
    expect(await deleted.json()).toEqual({ deleted: true });
    expect(await counts(scope.conversationId)).toEqual({ conversations: 0, messages: 0, parts: 0, runs: 0 });
    expect((await call(thread.GET, scope, alex)).status).toBe(404);
    expect((await submit(scope, alex, submission, text)).status).toBe(404);
  });

  it("limits the assistant to owners and admins in the app and in PostgreSQL", async () => {
    const scope = await create(alex, ministryA);
    for (const person of [member, viewer, guest, collaborator]) {
      expect((await call(collection.GET, { tenantId: ministryA }, person)).status).toBe(404);
      expect((await call(collection.POST, { tenantId: ministryA }, person, { method: "POST", body: { title: "Blocked" } })).status).toBe(404);
      expect((await submit(scope, person, randomUUID(), "Blocked")).status).toBe(404);
      await expect(withSqlScope(person.id, ministryA, tx => tx.execute(sql`
        insert into ai_conversations (tenant_id, owner_id, title) values (${ministryA}, ${person.id}, 'Blocked')
      `))).rejects.toMatchObject({ cause: { code: "42501" } });
    }
    // A demoted admin loses access to their own history until promoted again.
    const demoted = await create(sam, ministryA);
    await putMember(db, alex.id, ministryA, sam.email, "member");
    expect((await call(thread.GET, demoted, sam)).status).toBe(404);
    expect((await withSqlScope(sam.id, ministryA, tx => tx.execute(sql`select 1 from ai_conversations where id = ${demoted.conversationId}`))).rowCount).toBe(0);
    await putMember(db, alex.id, ministryA, sam.email, "admin");
    expect((await call(thread.GET, demoted, sam)).status).toBe(200);
  });

  it("caps conversations and hourly submissions per person, without counting retries", async () => {
    const scope = await create(alex, ministryB);
    const retry = randomUUID();
    for (let turn = 0; turn < ASSISTANT_LIMITS.submissionsPerHour; turn += 1) {
      const id = turn === 0 ? retry : randomUUID();
      expect((await submit(scope, alex, id, "Synthetic limit " + turn)).status).toBe(200);
    }
    expect((await submit(scope, alex, retry, "Synthetic limit 0")).status).toBe(200);
    const limited = await submit(scope, alex, randomUUID(), "One too many");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("private, no-store");
    // Deleting the conversation does not reset the hourly count.
    expect((await call(thread.DELETE, scope, alex, { method: "DELETE" })).status).toBe(200);
    const fresh = await create(alex, ministryB);
    expect((await submit(fresh, alex, randomUUID(), "After deleting")).status).toBe(429);
    await expect(withSqlScope(alex.id, ministryB, tx => tx.execute(sql`delete from ai_submission_usage`)))
      .rejects.toMatchObject({ cause: { code: "42501" } });
    await fixture.admin.query("update ai_submission_usage set created_at = now() - interval '61 minutes' where tenant_id = $1 and owner_id = $2", [ministryB, alex.id]);
    expect((await submit(fresh, alex, randomUUID(), "After the hour")).status).toBe(200);

    const existing = (await fixture.admin.query("select count(*)::int as n from ai_conversations where tenant_id = $1 and owner_id = $2", [ministryB, alex.id])).rows[0].n;
    await fixture.admin.query("insert into ai_conversations (tenant_id, owner_id, title) select $1, $2, 'Bulk ' || g from generate_series(1, $3::int) g",
      [ministryB, alex.id, ASSISTANT_LIMITS.conversations - existing - 1]);
    const results = await Promise.all([0, 1, 2].map(() => call(collection.POST, { tenantId: ministryB }, alex, { method: "POST", body: { title: "Race" } })));
    expect(results.map(response => response.status).sort()).toEqual([200, 429, 429]);
    await fixture.admin.query("delete from ai_conversations where tenant_id = $1 and owner_id = $2", [ministryB, alex.id]);
  });

  it("serializes concurrent submissions with one turn and one run per key, and detects changed text", async () => {
    const scope = await create(alex, ministryA);
    const first = randomUUID();
    const second = randomUUID();
    const attempts = await Promise.all([
      submit(scope, alex, first, "first"),
      submit(scope, alex, first.toUpperCase(), "first"),
      submit(scope, alex, second, "second"),
      submit(scope, alex, second, "second"),
    ]);
    expect(attempts.map(response => response.status)).toEqual([200, 200, 200, 200]);
    const [one, oneAgain, two, twoAgain] = await Promise.all(attempts.map(response => response.json())) as Submission[];
    expect(one).toEqual(oneAgain);
    expect(two).toEqual(twoAgain);
    expect(one.run.id).not.toBe(two.run.id);
    expect((await submit(scope, alex, first, "changed")).status).toBe(409);
    expect(await counts(scope.conversationId)).toEqual({ conversations: 1, messages: 2, parts: 2, runs: 2 });
    const history = await (await call(thread.GET, scope, alex)).json();
    expect(history.messages.map(({ position }: { position: number }) => position)).toEqual([1, 2]);
  });

  it("enforces the kill switch before origin, sessions and validation, checks origin, and rejects oversized and malformed payloads privately", async () => {
    const scope = await create(alex, ministryA);
    vi.stubEnv("HARVEST_ASSISTANT", undefined);
    expect((await call(collection.GET, { tenantId: ministryA })).status).toBe(404);
    for (const route of [collection, thread, messages]) expect(route.OPTIONS().status).toBe(404);
    expect((await call(messages.POST, scope, undefined, { method: "POST", origin: "https://wrong.example.invalid", rawBody: "{" })).status).toBe(404);
    vi.stubEnv("HARVEST_ASSISTANT", "enabled");
    expect(messages.OPTIONS().headers.get("allow")).toBe("OPTIONS, POST");
    expect((await call(thread.GET, scope)).status).toBe(401);
    const invalidCursor = encodeURIComponent("0000-01-01T00:00:00.000000Z~" + scope.conversationId);
    expect((await call(collection.GET, { tenantId: ministryA }, alex, { query: "?cursor=" + invalidCursor })).status).toBe(400);
    expect((await call(thread.DELETE, scope, alex, { method: "DELETE", origin: "https://wrong.example.invalid" })).status).toBe(403);

    const logging = (["error", "warn", "log", "info", "debug"] as const).map(method => vi.spyOn(console, method));
    const marker = "synthetic-private-log-marker";
    const bad = await call(messages.POST, scope, alex, { method: "POST", body: {
      submissionId: randomUUID(), text: marker, tenantId: ministryB, ownerId: sam.id, role: "assistant", approvalId: randomUUID(),
    } });
    expect(bad.status).toBe(400);
    expect(bad.headers.get("cache-control")).toBe("private, no-store");
    expect(await bad.text()).not.toContain(marker);
    expect((await submit(scope, alex, randomUUID(), "é".repeat(4097))).status).toBe(400);
    expect((await submit(scope, alex, randomUUID(), "x\0y")).status).toBe(400);
    expect((await call(messages.POST, scope, alex, { method: "POST", rawBody: "{invalid" })).status).toBe(400);
    expect((await submit(scope, alex, randomUUID(), marker.repeat(5000))).status).toBe(413);
    expect((await submit(scope, alex, randomUUID(), marker)).status).toBe(200);
    for (const log of logging) expect(log).not.toHaveBeenCalled();
    const audit = await fixture.admin.query("select count(*)::int as matches from audit_logs where metadata::text like $1", ["%" + marker + "%"]);
    expect(audit.rows[0].matches).toBe(0);
  });

  it("paginates private conversations and ordered message history", async () => {
    const scope = await create(sam, ministryB);
    for (let turn = 1; turn <= 26; turn += 1) {
      expect((await submit(scope, sam, randomUUID(), "Synthetic turn " + turn)).status).toBe(200);
    }
    const first = await (await call(thread.GET, scope, sam)).json();
    expect(first.messages).toHaveLength(25);
    expect(first.nextAfter).toBe(25);
    const second = await (await call(thread.GET, scope, sam, { query: "?after=25" })).json();
    expect(second.messages).toMatchObject([{ position: 26 }]);
    expect(second.nextAfter).toBeNull();

    for (let index = 1; index <= 25; index += 1) await create(sam, ministryB, "Synthetic thread " + index);
    const index = await (await call(collection.GET, { tenantId: ministryB }, sam)).json();
    expect(index.conversations).toHaveLength(25);
    const boundary = { tenantId: ministryB, conversationId: index.conversations.at(-1).id as string };
    expect((await call(thread.DELETE, boundary, sam, { method: "DELETE" })).status).toBe(200);
    const tail = await (await call(collection.GET, { tenantId: ministryB }, sam, { query: "?cursor=" + encodeURIComponent(index.nextCursor) })).json();
    expect(tail).toMatchObject({ conversations: [{ id: scope.conversationId }], nextCursor: null });
  });

  it("removes a revoked person's scoped history and hooks into account erasure through membership deletion", async () => {
    const scope = await create(revoked, ministryA);
    expect((await submit(scope, revoked, randomUUID(), "Synthetic text")).status).toBe(200);
    await fixture.admin.query("delete from workspace_members where tenant_id = $1 and user_id = $2", [ministryA, revoked.id]);
    expect((await call(thread.GET, scope, revoked)).status).toBe(404);
    expect((await call(collection.GET, { tenantId: ministryA }, revoked)).status).toBe(404);
    expect(await counts(scope.conversationId)).toEqual({ conversations: 0, messages: 0, parts: 0, runs: 0 });
    await putMember(db, alex.id, ministryA, revoked.email, "admin");
    expect((await call(thread.GET, scope, revoked)).status).toBe(404);
    const next = await create(revoked, ministryA);
    expect((await submit(next, revoked, randomUUID(), "Synthetic text")).status).toBe(200);
    expect((await fixture.admin.query("select count(*)::int as n from ai_submission_usage where owner_id = $1", [revoked.id])).rows[0].n).toBeGreaterThan(0);
    await expect(deleteMyAccount(db, revoked.id, revoked.signedInAt, { confirm: "DELETE" }, null))
      .resolves.toHaveProperty("reference");
    expect((await call(thread.GET, next, revoked)).status).toBe(401);
    expect(await counts(next.conversationId)).toEqual({ conversations: 0, messages: 0, parts: 0, runs: 0 });
    expect((await fixture.admin.query("select count(*)::int as n from ai_submission_usage where owner_id = $1", [revoked.id])).rows[0].n).toBe(0);
  });

  it("forces RLS for all five tables and restricts reads and writes even when calling PostgreSQL directly", async () => {
    const scope = await create(alex, ministryA);
    const receipt: Submission = await (await submit(scope, alex, randomUUID(), "Synthetic text")).json();
    const result = await fixture.admin.query(
      "select relname, relrowsecurity, relforcerowsecurity, " +
      "has_table_privilege('harvest_worker', oid, 'SELECT') as worker_can_read " +
      "from pg_class where relname = any($1) order by relname", [tables]);
    expect(result.rows).toHaveLength(tables.length);
    const usage = await fixture.admin.query("select relrowsecurity, relforcerowsecurity, has_table_privilege('harvest_worker', oid, 'SELECT') as worker_can_read, " +
      "has_table_privilege('harvest_app', oid, 'DELETE') as app_can_delete from pg_class where relname = 'ai_submission_usage'");
    expect(usage.rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true, worker_can_read: false, app_can_delete: false }]);
    expect((await withSqlScope(sam.id, ministryA, tx => tx.execute(sql`select 1 from ai_submission_usage where owner_id = ${alex.id}`))).rowCount).toBe(0);
    expect(result.rows).toEqual(expect.arrayContaining(tables.map(relname =>
      ({ relname, relrowsecurity: true, relforcerowsecurity: true, worker_can_read: false }))));
    for (const table of tables) {
      const byId = table === "ai_conversations" ? sql`id` : sql`conversation_id`;
      const read = () => sql`select 1 from ${sql.identifier(table)} where ${byId} = ${scope.conversationId}`;
      expect((await db.execute(read())).rowCount).toBe(0);
      expect((await withSqlScope(sam.id, ministryA, tx => tx.execute(read()))).rowCount).toBe(0);
      expect((await withSqlScope(alex.id, ministryB, tx => tx.execute(read()))).rowCount).toBe(0);
      expect((await withSqlScope(alex.id, ministryA, tx => tx.execute(read()))).rowCount).toBe(1);
      await expect(fixture.workerPool.query("select 1 from " + table)).rejects.toMatchObject({ code: "42501" });
    }
    expect((await withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      update ai_conversations set title = 'Blocked' where id = ${scope.conversationId}
    `))).rowCount).toBe(0);
    expect((await withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      delete from ai_conversations where id = ${scope.conversationId}
    `))).rowCount).toBe(0);
    await expect(withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      insert into ai_conversations (tenant_id, owner_id, title) values (${ministryA}, ${alex.id}, 'Blocked')
    `))).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      insert into ai_messages (tenant_id, owner_id, conversation_id, position, role)
      values (${ministryA}, ${alex.id}, ${scope.conversationId}, 2, 'user')
    `))).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      insert into ai_message_parts (tenant_id, owner_id, conversation_id, message_id, position, kind, text)
      values (${ministryA}, ${alex.id}, ${scope.conversationId}, ${receipt.messageId}, 2, 'text', 'Blocked')
    `))).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      insert into ai_runs (tenant_id, owner_id, conversation_id, message_id, submission_id)
      values (${ministryA}, ${alex.id}, ${scope.conversationId}, ${receipt.messageId}, ${randomUUID()})
    `))).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withSqlScope(sam.id, ministryA, tx => tx.execute(sql`
      insert into ai_messages (tenant_id, owner_id, conversation_id, position, role)
      values (${ministryA}, ${sam.id}, ${scope.conversationId}, 2, 'user')
    `))).rejects.toMatchObject({ cause: { code: "23503" } });
    const other = await create(alex, ministryB);
    await expect(withSqlScope(alex.id, ministryB, tx => tx.execute(sql`
      insert into ai_message_parts (tenant_id, owner_id, conversation_id, message_id, position, kind, text)
      values (${ministryB}, ${alex.id}, ${other.conversationId}, ${receipt.messageId}, 1, 'text', 'Blocked')
    `))).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(withSqlScope(alex.id, ministryA, tx => tx.execute(sql`
      update ai_runs set status = 'succeeded' where id = ${receipt.run.id}
    `))).rejects.toMatchObject({ cause: { code: "42501" } });
  });
});
