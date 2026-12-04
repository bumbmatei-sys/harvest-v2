import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { makeAuth } from "../../src/server/auth";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { withTenant } from "../../src/server/tenancy";
import { ASSISTANT_USAGE_POLICY, type AssistantUsagePolicy } from "../../src/server/ai/config";
import {
  allocateAssistantToolStep, releaseAssistantSlot, reserveAssistantUsage, settleAssistantUsage, settleExpiredAssistantUsage,
  type ReservationRequest,
} from "../../src/server/ai/usage";
import * as usageRoute from "../../src/app/api/workspaces/[tenantId]/assistant/usage/route";
import { testDatabase } from "../database";

const mailbox = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => db }));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => auth }));
vi.mock("../../src/server/email", () => ({
  sendSignInCode: async (email: string, otp: string) => { mailbox.set(email, otp); },
}));

type Person = { email: string; id: string; cookie: string };
const origin = "http://localhost:3000";
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool;
let db: ReturnType<typeof drizzle<typeof schema>>;
let auth: ReturnType<typeof makeAuth>;
let owner: Person, admin: Person, member: Person, outsider: Person, leaver: Person;
let ministry: string, other: string;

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
  owner = await signIn("usage-owner@example.invalid");
  admin = await signIn("usage-admin@example.invalid");
  member = await signIn("usage-member@example.invalid");
  outsider = await signIn("usage-outsider@example.invalid");
  leaver = await signIn("usage-leaver@example.invalid");
  ministry = (await createWorkspace(db, owner.id, "Synthetic usage ministry")).tenantId;
  other = (await createWorkspace(db, outsider.id, "Synthetic other ministry")).tenantId;
  await putMember(db, owner.id, ministry, admin.email, "admin");
  await putMember(db, owner.id, ministry, member.email, "member");
  await putMember(db, owner.id, ministry, leaver.email, "admin");
});
beforeEach(() => { vi.stubEnv("HARVEST_ASSISTANT", "enabled"); });
afterEach(async () => {
  vi.stubEnv("HARVEST_ASSISTANT", undefined);
  // Each test starts from an empty ledger. Only the superuser fixture may delete reservations.
  await fixture.admin.query("delete from ai_usage_reservations");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await pool?.end();
  await fixture?.close();
});

const zeroPrice = { inputMicroUsdPerMillion: 0, outputMicroUsdPerMillion: 0 };
const price = { inputMicroUsdPerMillion: 3_000_000, outputMicroUsdPerMillion: 15_000_000 };
function request(overrides: Partial<ReservationRequest> = {}): ReservationRequest {
  return { runId: randomUUID(), attempt: 1, inputTokens: 1_000, outputTokenCap: 1_000, price, toolSteps: 2, ...overrides };
}
function policy(overrides: Partial<AssistantUsagePolicy> = {}): AssistantUsagePolicy {
  return { ...ASSISTANT_USAGE_POLICY, dailyPerson: { ...ASSISTANT_USAGE_POLICY.dailyPerson },
    monthlyMinistry: { ...ASSISTANT_USAGE_POLICY.monthlyMinistry }, ...overrides };
}
const as = <T>(person: Person, tenantId: string, work: Parameters<typeof withTenant<T>>[4]) =>
  withTenant(db, person.id, tenantId, "workspace:read", work);
const reserve = (person: Person, input = request(), limits = policy(), tenantId = ministry) =>
  as(person, tenantId, (tx, tenant) => reserveAssistantUsage(tx, { tenantId: tenant, ownerId: person.id }, input, limits));
const settle = (person: Person, input: Parameters<typeof settleAssistantUsage>[2]) =>
  as(person, ministry, (tx, tenant) => settleAssistantUsage(tx, { tenantId: tenant, ownerId: person.id }, input));
async function row(runId: string) {
  return (await fixture.admin.query("select * from ai_usage_reservations where run_id = $1", [runId])).rows[0];
}
// Ages a reservation without the guard trigger, which keeps reserved_at on the database clock for the app role.
async function age(runId: string, interval: string) {
  const client = await fixture.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    await client.query(`update ai_usage_reservations set reserved_at = reserved_at - interval '${interval}' where run_id = $1`, [runId]);
  } finally {
    await client.query("reset session_replication_role");
    client.release();
  }
}
function usage(person: Person, tenantId = ministry) {
  return usageRoute.GET(new Request(`https://untrusted.example.invalid/api/workspaces/${tenantId}/assistant/usage`, {
    headers: { cookie: person.cookie, origin, "x-harvest-role": "owner", "x-harvest-user-id": owner.id },
  }), { params: Promise.resolve({ tenantId }) });
}

describe("AI-1c usage reservations", () => {
  it("reserves the worst case once per attempt with the database clock", async () => {
    const input = request();
    expect(await reserve(admin, input)).toMatchObject({ code: "allowed" });
    const stored = await row(input.runId);
    // 1,000 input at $3/M plus 1,000 output at $15/M = 18,000 micro-USD.
    expect(stored).toMatchObject({ status: "held", reserved_tokens: "2000", reserved_micro_usd: "18000", tool_steps_used: 0 });
    const { rows: [{ drift }] } = await fixture.admin.query("select extract(epoch from now() - $1::timestamptz) as drift", [stored.reserved_at]);
    expect(Math.abs(Number(drift))).toBeLessThan(60);
    expect(await reserve(admin, input)).toMatchObject({ code: "already_reserved" });
    expect((await fixture.admin.query("select count(*)::int as n from ai_usage_reservations where run_id = $1", [input.runId])).rows[0].n).toBe(1);
  });

  it("stops at the daily per-person cap and the monthly ministry cap", async () => {
    const limits = policy({ dailyPerson: { tokens: 4_000, microUsd: 1_000_000 }, monthlyMinistry: { tokens: 6_000, microUsd: 1_000_000 } });
    expect(await reserve(admin, request(), limits)).toMatchObject({ code: "allowed" });
    expect(await reserve(admin, request(), limits)).toMatchObject({ code: "allowed" });
    expect(await reserve(admin, request(), limits)).toEqual({ code: "daily_limit_reached", limit: "tokens" });
    // Another person still has a day left, until the ministry's month is used up.
    expect(await reserve(owner, request(), limits)).toMatchObject({ code: "allowed" });
    expect(await reserve(owner, request(), limits)).toEqual({ code: "ministry_budget_reached", limit: "tokens" });
    // A different ministry has its own month.
    expect(await reserve(outsider, request(), limits, other)).toMatchObject({ code: "allowed" });
    const costly = policy({ dailyPerson: { tokens: 1_000_000, microUsd: 20_000 } });
    expect(await reserve(outsider, request(), costly, other)).toEqual({ code: "daily_limit_reached", limit: "cost" });
  });

  it("refuses oversized requests and an incomplete policy", async () => {
    expect(await reserve(admin, request({ inputTokens: ASSISTANT_USAGE_POLICY.maxInputTokens + 1 }))).toEqual({ code: "request_too_large", limit: "input_tokens" });
    expect(await reserve(admin, request({ toolSteps: ASSISTANT_USAGE_POLICY.maxToolSteps + 1 }))).toEqual({ code: "tool_step_limit_reached" });
    const incomplete = { ...policy(), dailyPerson: { tokens: 10 } } as unknown as AssistantUsagePolicy;
    await expect(reserve(admin, request(), incomplete)).rejects.toThrow("AI_USAGE_POLICY_INVALID");
  });

  it("holds concurrency slots until release, and a stale slot stops counting", async () => {
    const limits = policy({ maxConcurrentMinistryRuns: 1 });
    const first = request({ price: zeroPrice });
    expect(await reserve(admin, first, limits)).toMatchObject({ code: "allowed" });
    expect(await reserve(owner, request({ price: zeroPrice }), limits)).toEqual({ code: "concurrency_limit_reached" });
    await as(admin, ministry, (tx, tenant) => releaseAssistantSlot(tx, { tenantId: tenant, ownerId: admin.id }, first));
    const second = request({ price: zeroPrice });
    expect(await reserve(owner, second, limits)).toMatchObject({ code: "allowed" });
    await age(second.runId, "16 minutes");
    expect(await reserve(admin, request({ price: zeroPrice }), limits)).toMatchObject({ code: "allowed" });
  });

  it("lets only the cap's worth of concurrent reservations through", async () => {
    const limits = policy({ dailyPerson: { tokens: 1_000_000, microUsd: 1_000_000 }, monthlyMinistry: { tokens: 6_000, microUsd: 1_000_000 } });
    const people = [admin, owner, admin, owner, admin, owner, admin, owner];
    const outcomes = await Promise.all(people.map(person => reserve(person, request(), limits)));
    expect(outcomes.filter(outcome => outcome.code === "allowed")).toHaveLength(3);
    expect(outcomes.filter(outcome => outcome.code === "ministry_budget_reached")).toHaveLength(5);
  });

  it("settles reported usage once and charges it in full, even above the reservation", async () => {
    const input = request();
    await reserve(admin, input);
    expect(await settle(admin, { ...input, status: "succeeded", actual: { inputTokens: 100, outputTokens: 50 }, releaseSlot: true }))
      .toMatchObject({ code: "settled", usage: "reported", charged: { tokens: 150, microUsd: 1_050 }, delta: { tokens: -1_850, microUsd: -16_950 } });
    expect(await row(input.runId)).toMatchObject({ status: "settled", run_status: "succeeded", charged_tokens: "150", charged_micro_usd: "1050" });
    expect((await row(input.runId)).slot_released_at).not.toBeNull();
    expect(await settle(admin, { ...input, status: "failed", actual: { inputTokens: 0, outputTokens: 0 } })).toEqual({ code: "already_settled" });

    const over = request();
    await reserve(admin, over);
    expect(await settle(admin, { ...over, status: "failed", actual: { inputTokens: 5_000, outputTokens: 5_000 } }))
      .toMatchObject({ code: "settled", overruns: { inputTokens: true, outputTokens: true, cost: true }, charged: { tokens: 10_000, microUsd: 90_000 } });
    const response = await usage(owner);
    expect(await response.json()).toMatchObject({ person: { tokens: 0, microUsd: 0 }, ministry: { tokens: 10_150, microUsd: 91_050 } });
  });

  it("keeps unknown usage held for 24 hours, then charges the reservation", async () => {
    const input = request();
    await reserve(admin, input);
    expect(await settle(admin, { ...input, status: "cancelled", actual: null })).toEqual({ code: "usage_pending" });
    expect(await row(input.runId)).toMatchObject({ status: "held" });
    expect(await as(admin, ministry, (tx, tenant) => settleExpiredAssistantUsage(tx, { tenantId: tenant, ownerId: admin.id }))).toBe(0);
    await age(input.runId, "24 hours 1 minute");
    expect(await as(admin, ministry, (tx, tenant) => settleExpiredAssistantUsage(tx, { tenantId: tenant, ownerId: admin.id }))).toBe(1);
    expect(await row(input.runId)).toMatchObject({ status: "settled", usage: "expired_unknown", charged_tokens: "2000", charged_micro_usd: "18000" });
  });

  it("takes tool steps one at a time within the reserved allowance", async () => {
    const input = request({ toolSteps: 2 });
    await reserve(admin, input);
    const step = () => as(admin, ministry, (tx, tenant) => allocateAssistantToolStep(tx, { tenantId: tenant, ownerId: admin.id }, input));
    expect(await step()).toEqual({ code: "allowed" });
    expect(await step()).toEqual({ code: "allowed" });
    expect(await step()).toEqual({ code: "tool_step_limit_reached" });
    await settle(admin, { ...input, status: "succeeded", actual: { inputTokens: 1, outputTokens: 1 } });
    expect(await step()).toEqual({ code: "already_settled" });
    expect(await as(admin, ministry, (tx, tenant) => allocateAssistantToolStep(tx, { tenantId: tenant, ownerId: admin.id }, request())))
      .toEqual({ code: "not_reserved" });
  });

  it("keeps reservations immutable, undeletable and owner-scoped in PostgreSQL", async () => {
    const input = request();
    await reserve(admin, input);
    const scoped = <T>(person: Person, tenantId: string, work: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>) =>
      db.transaction(async tx => {
        await tx.execute(sql`select set_config('app.user_id', ${person.id}, true), set_config('app.tenant_id', ${tenantId}, true)`);
        return work(tx);
      });
    const denied = { cause: { code: "42501" } };
    await expect(scoped(admin, ministry, tx => tx.execute(sql`update ai_usage_reservations set estimated_input_tokens = 0, reserved_tokens = 1000, reserved_micro_usd = 15000 where run_id = ${input.runId}`))).rejects.toMatchObject(denied);
    await expect(scoped(admin, ministry, tx => tx.execute(sql`update ai_usage_reservations set reserved_at = now() - interval '2 days' where run_id = ${input.runId}`))).rejects.toMatchObject(denied);
    await expect(scoped(admin, ministry, tx => tx.execute(sql`delete from ai_usage_reservations where run_id = ${input.runId}`))).rejects.toMatchObject(denied);
    await expect(scoped(admin, ministry, tx => tx.execute(sql`update ai_usage_reservations set tool_steps_used = 2 where run_id = ${input.runId}`))).rejects.toMatchObject(denied);
    await expect(scoped(admin, ministry, tx => tx.execute(sql`update ai_usage_reservations set status = 'settled', run_status = 'failed', usage = 'expired_unknown',
      charged_tokens = reserved_tokens, charged_micro_usd = reserved_micro_usd, settled_at = now() where run_id = ${input.runId}`))).rejects.toMatchObject({ cause: { code: "23514" } });
    // Another person's row is visible to a ministry admin for totals, but cannot be changed by them.
    const updated = await scoped(owner, ministry, tx => tx.execute(sql`update ai_usage_reservations set slot_released_at = now() where run_id = ${input.runId}`));
    expect(updated.rowCount).toBe(0);
    for (const person of [member, outsider]) {
      expect((await scoped(person, ministry, tx => tx.execute(sql`select 1 from ai_usage_reservations`))).rowCount).toBe(0);
      await expect(scoped(person, ministry, tx => tx.execute(sql`insert into ai_usage_reservations (tenant_id, owner_id, run_id, attempt,
        estimated_input_tokens, estimated_output_tokens, output_token_cap, input_micro_usd_per_million, output_micro_usd_per_million,
        tool_steps, reserved_tokens, reserved_micro_usd) values (${ministry}, ${person.id}, ${randomUUID()}, 1, 0, 0, 0, 0, 0, 0, 0, 0)`))).rejects.toMatchObject(denied);
    }
    await expect(fixture.workerPool.query("select 1 from ai_usage_reservations")).rejects.toMatchObject({ code: "42501" });
    await expect(reserve(member, request())).rejects.toMatchObject(denied);
  });

  it("shows owners and admins their own day and the ministry total, and nothing to anyone else", async () => {
    await reserve(admin, request());
    await reserve(owner, request());
    const forOwner = await usage(owner);
    expect(forOwner.headers.get("cache-control")).toBe("private, no-store");
    expect(await forOwner.json()).toEqual({
      day: expect.any(String), person: { tokens: 2_000, microUsd: 18_000, limits: ASSISTANT_USAGE_POLICY.dailyPerson },
      ministry: { month: expect.any(String), tokens: 4_000, microUsd: 36_000, limits: ASSISTANT_USAGE_POLICY.monthlyMinistry },
    });
    expect(await (await usage(admin)).json()).toEqual({
      day: expect.any(String), person: { tokens: 2_000, microUsd: 18_000, limits: ASSISTANT_USAGE_POLICY.dailyPerson },
      ministry: { month: expect.any(String), tokens: 4_000, microUsd: 36_000, limits: ASSISTANT_USAGE_POLICY.monthlyMinistry },
    });
    for (const person of [member, outsider]) expect((await usage(person)).status).toBe(404);
    vi.stubEnv("HARVEST_ASSISTANT", undefined);
    expect((await usage(owner)).status).toBe(404);
  });

  it("keeps a leaver's spend in the ministry's month without identifying them", async () => {
    const mine = request();
    const theirs = request();
    await reserve(leaver, mine);
    await reserve(admin, theirs);
    const before = await (await usage(owner)).json();
    await fixture.admin.query("delete from workspace_members where tenant_id = $1 and user_id = $2", [ministry, leaver.id]);
    expect(await row(mine.runId)).toMatchObject({ owner_id: null, status: "held" });
    expect(await row(theirs.runId)).toMatchObject({ owner_id: admin.id });
    expect((await (await usage(owner)).json()).ministry).toEqual(before.ministry);
    await putMember(db, owner.id, ministry, leaver.email, "admin");
  });

  it("leaves yesterday's reservations out of today's personal total", async () => {
    const yesterday = request();
    await reserve(owner, yesterday);
    await age(yesterday.runId, "1 day");
    const today = await (await usage(owner)).json();
    expect(today.person).toMatchObject({ tokens: 0, microUsd: 0 });
  });

  it("lets a demoted person settle and release their own reservation", async () => {
    const input = request();
    await reserve(admin, input);
    await putMember(db, owner.id, ministry, admin.email, "member");
    try {
      expect(await settle(admin, { ...input, status: "succeeded", actual: { inputTokens: 1, outputTokens: 1 }, releaseSlot: true }))
        .toMatchObject({ code: "settled" });
      expect(await row(input.runId)).toMatchObject({ status: "settled" });
      expect((await row(input.runId)).slot_released_at).not.toBeNull();
    } finally {
      await putMember(db, owner.id, ministry, admin.email, "admin");
    }
  });

  it("keeps the first reservation when a retry carries different estimates", async () => {
    const input = request();
    await reserve(admin, input);
    expect(await reserve(admin, { ...input, inputTokens: 5 })).toMatchObject({ code: "already_reserved" });
    expect(await row(input.runId)).toMatchObject({ estimated_input_tokens: "1000" });
  });
});
