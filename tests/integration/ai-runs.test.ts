import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { makeAuth } from "../../src/server/auth";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { fakeModel, fakeModelCapabilities } from "../../src/server/ai/fake-model";
import type { AssistantModels } from "../../src/server/ai/models";
import * as collection from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/route";
import * as thread from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/route";
import * as messages from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/messages/route";
import * as start from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/start/route";
import * as events from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/events/route";
import * as cancel from "../../src/app/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/cancel/route";
import { testDatabase } from "../database";

const mailbox = vi.hoisted(() => new Map<string, string>());
// Each test sets the fake script the server's model configuration uses.
const script = vi.hoisted(() => ({ steps: [] as unknown[], price: { inputMicroUsdPerMillion: 0, outputMicroUsdPerMillion: 0 }, timeoutMs: 20_000 }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => { throw new Error("outside a request scope"); } }));
vi.mock("../../src/db/client", () => ({ getDb: () => db }));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => auth }));
vi.mock("../../src/server/email", () => ({
  sendSignInCode: async (email: string, otp: string) => { mailbox.set(email, otp); },
}));
vi.mock("../../src/server/ai/models", () => ({
  assistantModels: (): AssistantModels => ({
    configuration: {
      models: new Map([["fake", { provider: "harvest", model: "fake", transport: "fake" as const, capabilities: fakeModelCapabilities,
        adapter: fakeModel(script.steps as Parameters<typeof fakeModel>[0]) }]]),
      defaultModel: "fake", timeoutMs: script.timeoutMs, maxOutputTokens: fakeModelCapabilities.maxOutputTokens,
    },
    prices: new Map([["fake", script.price]]),
  }),
}));

type Person = { email: string; id: string; cookie: string };
const origin = "http://localhost:3000";
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool;
let db: ReturnType<typeof drizzle<typeof schema>>;
let auth: ReturnType<typeof makeAuth>;
let alex: Person, sam: Person, member: Person;
let ministry: string;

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
  return { email, id: session.user.id, cookie };
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  fixture = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: fixture.appURL, max: 8 });
  db = drizzle(pool, { schema });
  auth = makeAuth(db, { baseURL: origin, trustedOrigins: [origin], secret: randomBytes(48).toString("base64url") });
  alex = await signIn("runs-alex@example.invalid");
  sam = await signIn("runs-sam@example.invalid");
  member = await signIn("runs-member@example.invalid");
  ministry = (await createWorkspace(db, alex.id, "Synthetic run ministry")).tenantId;
  await putMember(db, alex.id, ministry, sam.email, "admin");
  await putMember(db, alex.id, ministry, member.email, "member");
});
beforeEach(() => {
  vi.stubEnv("HARVEST_ASSISTANT", "enabled");
  script.steps = [{ type: "text", text: "Hello " }, { type: "text", text: "there" }, { type: "finish", usage: { inputTokens: 10, outputTokens: 2 } }];
  script.price = { inputMicroUsdPerMillion: 0, outputMicroUsdPerMillion: 0 };
  script.timeoutMs = 20_000;
});
afterEach(() => { vi.stubEnv("HARVEST_ASSISTANT", undefined); });
afterAll(async () => {
  vi.unstubAllEnvs();
  await pool?.end();
  await fixture?.close();
});

type Route<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;
function call<P extends { tenantId: string }>(route: Route<P>, params: P, actor: Person,
  options: { method?: string; body?: unknown; query?: string; origin?: string; signal?: AbortSignal } = {}) {
  return route(new Request("https://untrusted.example.invalid/api/assistant" + (options.query ?? ""), {
    method: options.method ?? "GET", signal: options.signal,
    headers: { "content-type": "application/json", origin: options.origin ?? origin, cookie: actor.cookie, "x-harvest-user-id": alex.id },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }), { params: Promise.resolve(params) });
}
async function lines(response: Response) {
  return (await response.text()).split("\n").filter(Boolean).map(line => JSON.parse(line));
}
async function newRun(actor = alex, text = "Synthetic question") {
  const created = await call(collection.POST, { tenantId: ministry }, actor, { method: "POST", body: { title: "Synthetic" } });
  const conversationId = (await created.json()).id as string;
  const sent = await call(messages.POST, { tenantId: ministry, conversationId }, actor, { method: "POST", body: { submissionId: randomUUID(), text } });
  expect(sent.status, await sent.clone().text()).toBe(200);
  const { run } = await sent.json();
  return { tenantId: ministry, conversationId, runId: run.id as string };
}
const startRun = (ids: Awaited<ReturnType<typeof newRun>>, actor = alex) => call(start.POST, ids, actor, { method: "POST" });
async function runRow(runId: string) {
  return (await fixture.admin.query("select * from ai_runs where id = $1", [runId])).rows[0];
}
async function waitFor(check: () => Promise<boolean>, ms = 10_000) {
  const until = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > until) throw new Error("timed out");
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

describe("AI-1d reload-safe runs", () => {
  it("streams a run, stores the reply, and replays the same events after a reload", async () => {
    const ids = await newRun();
    const response = await startRun(ids);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const streamed = await lines(response);
    expect(streamed.map(event => event.type)).toEqual([...streamed.slice(0, -1).map(() => "text"), "finish"]);
    expect(streamed.filter(event => event.type === "text").map(event => event.text).join("")).toBe("Hello there");
    expect(streamed.map(event => event.sequence)).toEqual(streamed.map((_, index) => index));
    const finish = streamed.at(-1);
    expect(finish.messageId).toEqual(expect.any(String));

    const replay = await lines(await call(events.GET, ids, alex));
    expect(replay).toEqual(streamed);
    const resumed = await lines(await call(events.GET, ids, alex, { query: "?after=0" }));
    expect(resumed).toEqual(streamed.slice(1));

    const history = await (await call(thread.GET, ids, alex)).json();
    expect(history.messages.map((item: { role: string }) => item.role)).toEqual(["user", "assistant"]);
    expect(history.messages[1].parts.map((part: { text: string }) => part.text).join("")).toBe("Hello there");
    expect(await runRow(ids.runId)).toMatchObject({ status: "succeeded", reply_message_id: finish.messageId, lease_token: null });
    const usage = (await fixture.admin.query("select * from ai_usage_reservations where run_id = $1", [ids.runId])).rows;
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ status: "settled", usage: "reported", charged_tokens: "12" });
    expect(usage[0].slot_released_at).not.toBeNull();
  });

  it("never runs a message twice, even when started concurrently or again", async () => {
    const ids = await newRun();
    script.steps = [{ type: "wait", ms: 300 }, { type: "text", text: "Once" }, { type: "finish", usage: { inputTokens: 1, outputTokens: 1 } }];
    const responses = await Promise.all([startRun(ids), startRun(ids), startRun(ids)]);
    const bodies = await Promise.all(responses.map(lines));
    for (const body of bodies) expect(body.filter(event => event.type === "text").map(event => event.text).join("")).toBe("Once");
    const again = await lines(await startRun(ids));
    expect(again.at(-1).type).toBe("finish");
    expect((await fixture.admin.query("select count(*)::int as n from ai_messages where conversation_id = $1 and role = 'assistant'", [ids.conversationId])).rows[0].n).toBe(1);
    expect((await fixture.admin.query("select count(*)::int as n from ai_usage_reservations where run_id = $1", [ids.runId])).rows[0].n).toBe(1);
  });

  it("keeps generating after the connection drops, and a reconnect picks up from the last sequence", async () => {
    const ids = await newRun();
    script.steps = [{ type: "text", text: "Part one. " }, { type: "wait", ms: 600 }, { type: "text", text: "Part two." },
      { type: "finish", usage: { inputTokens: 1, outputTokens: 1 } }];
    const controller = new AbortController();
    const response = await call(start.POST, ids, alex, { method: "POST", signal: controller.signal });
    const reader = response.body!.getReader();
    const first = JSON.parse(new TextDecoder().decode((await reader.read()).value).split("\n")[0]);
    expect(first).toMatchObject({ sequence: 0, type: "text" });
    await reader.cancel();
    controller.abort();
    await waitFor(async () => (await runRow(ids.runId)).status === "succeeded");
    const rest = await lines(await call(events.GET, ids, alex, { query: "?after=0" }));
    expect(rest.filter(event => event.type === "text").map(event => event.text).join("")).toBe("Part two.");
    expect(rest.at(-1).type).toBe("finish");
  });

  it("cancels a running run and a queued one", async () => {
    const running = await newRun();
    script.steps = [{ type: "text", text: "Start" }, { type: "wait", ms: 15_000 }, { type: "finish" }];
    const stream = startRun(running);
    await waitFor(async () => (await runRow(running.runId)).status === "running");
    expect(await (await call(cancel.POST, running, alex, { method: "POST" })).json()).toEqual({ status: "running" });
    const body = await lines(await stream);
    expect(body.at(-1)).toMatchObject({ type: "error", code: "cancelled" });
    await waitFor(async () => (await runRow(running.runId)).status === "cancelled");

    const queued = await newRun();
    expect(await (await call(cancel.POST, queued, alex, { method: "POST" })).json()).toEqual({ status: "cancelled" });
    expect(await lines(await call(events.GET, queued, alex))).toEqual([{ sequence: 0, type: "error", code: "cancelled" }]);
    expect(await lines(await startRun(queued))).toEqual([{ sequence: 0, type: "error", code: "cancelled" }]);
  });

  it("reports a queued run, refuses a follow-up while an answer is written, and stores replies in order", async () => {
    const ids = await newRun();
    expect(await lines(await call(events.GET, ids, alex))).toEqual([{ type: "status", status: "queued" }]);
    script.steps = [{ type: "wait", ms: 1_000 }, { type: "text", text: "First answer" }, { type: "finish" }];
    const first = startRun(ids);
    await waitFor(async () => (await runRow(ids.runId)).status === "running");
    const busy = await call(messages.POST, ids, alex, { method: "POST", body: { submissionId: randomUUID(), text: "Follow-up" } });
    expect(busy.status).toBe(409);
    await lines(await first);
    script.steps = [{ type: "text", text: "Second answer" }, { type: "finish" }];
    const sent = await call(messages.POST, ids, alex, { method: "POST", body: { submissionId: randomUUID(), text: "Follow-up" } });
    const second = { ...ids, runId: (await sent.json()).run.id as string };
    expect((await lines(await startRun(second))).at(-1).type).toBe("finish");
    const history = await (await call(thread.GET, ids, alex)).json();
    expect(history.messages.map((item: { role: string; parts: { text: string }[] }) => [item.role, item.parts.map(part => part.text).join("")]))
      .toEqual([["user", "Synthetic question"], ["assistant", "First answer"], ["user", "Follow-up"], ["assistant", "Second answer"]]);
  });

  it("does not answer a question that a later one has followed", async () => {
    const ids = await newRun();
    const sent = await call(messages.POST, ids, alex, { method: "POST", body: { submissionId: randomUUID(), text: "A later question" } });
    const later = { ...ids, runId: (await sent.json()).run.id as string };
    expect(await lines(await startRun(ids))).toEqual([{ sequence: 0, type: "error", code: "superseded" }]);
    expect((await runRow(ids.runId)).status).toBe("failed");
    expect((await lines(await startRun(later))).at(-1).type).toBe("finish");
  });

  it("settles a refusal before any model call at zero instead of holding the reservation", async () => {
    const ids = await newRun();
    script.timeoutMs = 0;
    expect(await lines(await startRun(ids))).toEqual([{ sequence: 0, type: "error", code: "invalid_configuration" }]);
    const { rows: [row] } = await fixture.admin.query("select status, usage, charged_tokens from ai_usage_reservations where run_id = $1", [ids.runId]);
    expect(row).toMatchObject({ status: "settled", usage: "reported", charged_tokens: "0" });
  });

  it("does not store an empty answer, but charges its usage", async () => {
    const ids = await newRun();
    script.steps = [{ type: "finish", usage: { inputTokens: 3, outputTokens: 0 } }];
    expect((await lines(await startRun(ids))).at(-1)).toEqual({ sequence: 0, type: "error", code: "empty_answer" });
    const history = await (await call(thread.GET, ids, alex)).json();
    expect(history.messages.map((item: { role: string }) => item.role)).toEqual(["user"]);
    const { rows: [row] } = await fixture.admin.query("select status, charged_tokens from ai_usage_reservations where run_id = $1", [ids.runId]);
    expect(row).toMatchObject({ status: "settled", charged_tokens: "3" });
  });

  it("fails an interrupted run once its lease lapses, without running it again", async () => {
    const ids = await newRun();
    script.steps = [{ type: "text", text: "Partial" }, { type: "wait", ms: 15_000 }, { type: "finish" }];
    void startRun(ids).then(lines).catch(() => undefined);
    await waitFor(async () => (await fixture.admin.query("select count(*)::int as n from ai_run_events where run_id = $1", [ids.runId])).rows[0].n > 0);
    // Simulate the writer's process stopping: its lease is in the past.
    const client = await fixture.admin.connect();
    try {
      await client.query("set session_replication_role = replica");
      await client.query("update ai_runs set lease_expires_at = now() - interval '1 second' where id = $1", [ids.runId]);
    } finally {
      await client.query("reset session_replication_role");
      client.release();
    }
    const replay = await lines(await call(events.GET, ids, alex));
    expect(replay.at(-1)).toMatchObject({ type: "error", code: "interrupted" });
    expect(await runRow(ids.runId)).toMatchObject({ status: "failed", error_code: "interrupted" });
    expect((await lines(await startRun(ids))).at(-1)).toMatchObject({ type: "error", code: "interrupted" });
    expect((await fixture.admin.query("select count(*)::int as n from ai_messages where conversation_id = $1 and role = 'assistant'", [ids.conversationId])).rows[0].n).toBe(0);
  });

  it("refuses a run over the usage caps before any model call", async () => {
    const ids = await newRun(alex, "x".repeat(8_000));
    script.price = { inputMicroUsdPerMillion: 100_000_000, outputMicroUsdPerMillion: 100_000_000 };
    expect(await lines(await startRun(ids))).toEqual([{ sequence: 0, type: "error", code: "request_too_large" }]);
    expect(await runRow(ids.runId)).toMatchObject({ status: "failed", error_code: "request_too_large" });
  });

  it("keeps every run private to its owner or admin and closed while the gate is off", async () => {
    const ids = await newRun();
    for (const person of [sam, member]) {
      expect((await call(events.GET, ids, person)).status).toBe(404);
      expect((await startRun(ids, person)).status).toBe(404);
      expect((await call(cancel.POST, ids, person, { method: "POST" })).status).toBe(404);
    }
    expect((await call(start.POST, ids, alex, { method: "POST", origin: "https://evil.example.invalid" })).status).toBe(403);
    vi.stubEnv("HARVEST_ASSISTANT", undefined);
    expect((await startRun(ids)).status).toBe(404);
    expect((await call(events.GET, ids, alex)).status).toBe(404);
    expect(await runRow(ids.runId)).toMatchObject({ status: "queued" });
  });

  it("stops writing when the person loses access mid-run", async () => {
    const ids = await newRun(sam);
    script.steps = [{ type: "text", text: "Before" }, { type: "wait", ms: 800 }, { type: "text", text: "After" }, { type: "finish" }];
    void startRun(ids, sam).then(lines).catch(() => undefined);
    await waitFor(async () => (await runRow(ids.runId)).status === "running");
    await putMember(db, alex.id, ministry, sam.email, "member");
    try {
      await waitFor(async () => (await fixture.admin.query("select slot_released_at from ai_usage_reservations where run_id = $1", [ids.runId])).rows[0]?.slot_released_at != null);
      const texts = (await fixture.admin.query("select text from ai_run_events where run_id = $1 and type = 'text'", [ids.runId])).rows.map(row => row.text).join("");
      expect(texts).not.toContain("After");
      expect((await fixture.admin.query("select count(*)::int as n from ai_messages where conversation_id = $1 and role = 'assistant'", [ids.conversationId])).rows[0].n).toBe(0);
    } finally {
      await putMember(db, alex.id, ministry, sam.email, "admin");
    }
  });

  it("keeps run events append-only and erased with the conversation", async () => {
    const ids = await newRun();
    await lines(await startRun(ids));
    const scoped = (sqlText: string) => db.transaction(async tx => {
      await tx.execute(sql`select set_config('app.user_id', ${alex.id}, true), set_config('app.tenant_id', ${ministry}, true)`);
      return tx.execute(sql.raw(sqlText));
    });
    await expect(scoped(`update ai_run_events set text = 'changed' where run_id = '${ids.runId}'`)).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(scoped(`delete from ai_run_events where run_id = '${ids.runId}'`)).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(scoped(`update ai_runs set status = 'running' where id = '${ids.runId}'`)).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(scoped(`insert into ai_run_events (tenant_id, owner_id, conversation_id, run_id, sequence, type, code)
      values ('${ministry}', '${alex.id}', '${ids.conversationId}', '${ids.runId}', 99, 'error', 'late')`)).rejects.toMatchObject({ cause: { code: "42501" } });
    expect((await call(thread.DELETE, ids, alex, { method: "DELETE" })).status).toBe(200);
    expect((await fixture.admin.query("select count(*)::int as n from ai_run_events where run_id = $1", [ids.runId])).rows[0].n).toBe(0);
  });
});
