import { randomBytes } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { createCrmActionConfirmations } from "../../src/server/ai/crm-action-confirmation";
import { executeCrmTool } from "../../src/server/ai/crm-tools";
import { readModelSafeCrm } from "../../src/server/ai/model-safe-crm";
import { createContact } from "../../src/server/contacts";
import { createDeal, listPipelines, moveDeal, updateStage } from "../../src/server/crm-deals";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: () => ({ api: { getSession } }) }));

const signingKey = randomBytes(32);
const proof = vi.fn(async () => true);
const confirmations = createCrmActionConfirmations({ signingKey, verifyPerson: proof });
const origin = "http://localhost:3000";
const owner = "confirmation-owner", member = "confirmation-member", downgraded = "confirmation-downgraded";
const email = (userId: string) => `${userId}@example.invalid`;
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let clients: Pool;
let workspaceId: string, otherWorkspace: string;

function request(userId = member, sessionId = "synthetic-session", from = origin) {
  return new Request(`${origin}/api/confirmation-contract-test`, {
    method: "POST",
    headers: { origin: from, "x-test-actor": userId, "x-test-session": sessionId },
  });
}

function action(title: string, actor = member) {
  return { db: drizzle(clients, { schema }), workspaceId, request: request(actor), proposal: { tool: "crm_create_task", args: { title } } };
}

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  clients = new Pool({ connectionString: fixture.appURL, max: 4 });
  await fixture.db.insert(schema.users).values([owner, member, downgraded].map((id) => ({ id, email: email(id), name: id })));
  workspaceId = (await createWorkspace(fixture.db, owner, "Synthetic confirmation ministry")).tenantId;
  otherWorkspace = (await createLegacyWorkspace(fixture.db, owner, "Synthetic other ministry")).tenantId;
  for (const actor of [member, downgraded]) await putMember(fixture.db, owner, workspaceId, email(actor), "member");
  await putMember(fixture.db, owner, otherWorkspace, email(member), "member");
});

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("HARVEST_ASSISTANT", "enabled");
  vi.stubEnv("HARVEST_AI_TOOL_EXECUTION", "enabled");
  getSession.mockReset().mockImplementation(async ({ headers }: { headers: Headers }) => {
    const userId = headers.get("x-test-actor"), id = headers.get("x-test-session");
    return userId && id ? { user: { id: userId }, session: { id, userId } } : null;
  });
  proof.mockReset().mockResolvedValue(true);
});

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
afterAll(async () => { await clients?.end(); await fixture?.close(); });

it("requires a separate person proof, a POST from the app origin and a verified session", async () => {
  const input = action("Synthetic unopened challenge");
  await expect(createCrmActionConfirmations({ signingKey }).review(input)).rejects.toMatchObject({ status: 404 });
  await expect(confirmations.review({ ...input, request: request(member, "session", "https://example.invalid") })).rejects.toMatchObject({ status: 403 });
  expect(getSession).not.toHaveBeenCalled();
  await expect(confirmations.review({ ...input, request: request("") })).rejects.toMatchObject({ status: 401 });
  expect(getSession).toHaveBeenLastCalledWith(expect.objectContaining({ query: { disableCookieCache: true } }));
  proof.mockResolvedValue(false);
  await expect(confirmations.review(input)).rejects.toMatchObject({ status: 403 });
  proof.mockResolvedValue(true);
  const { challenge } = await confirmations.review(input);
  vi.stubEnv("NODE_ENV", "production");
  await expect(confirmations.review(input)).rejects.toMatchObject({ status: 404 });
  await expect(confirmations.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 404 });
  await expect(confirmations.decide(input, challenge, "not-a-choice")).rejects.toMatchObject({ status: 404 });
  await expect(confirmations.execute(input, challenge)).rejects.toMatchObject({ status: 404 });
});

it("shows the card no binding hashes", async () => {
  const { summary } = await confirmations.review(action("Synthetic card summary"));
  expect(summary).not.toHaveProperty("argumentsHash");
  expect(summary).not.toHaveProperty("reviewHash");
  expect(summary).toMatchObject({ action: "crm_create_task", requiresHumanConfirmation: true });
});

it("binds the actor, active session, ministry, operation and canonical arguments", async () => {
  const input = action("Synthetic bound task");
  const { challenge, summary } = await confirmations.review(input);
  expect(summary.changes).toMatchObject({ title: input.proposal.args.title });
  for (const changed of [
    { ...input, request: request(owner) },
    { ...input, request: request(member, "another-session") },
    { ...input, workspaceId: otherWorkspace },
    { ...input, proposal: { tool: "crm_create_task", args: { ...input.proposal.args, priority: "high" } } },
  ]) await expect(confirmations.decide(changed, challenge, "approve")).rejects.toMatchObject({ status: 403 });
  proof.mockResolvedValue(false);
  await expect(confirmations.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 403 });
  proof.mockResolvedValue(true);
  await expect(confirmations.decide(input, challenge, "reject")).resolves.toEqual({ status: "rejected", execution: null });
  await expect(confirmations.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 409 });
  await expect(confirmations.execute(input, challenge)).rejects.toMatchObject({ status: 403 });
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("lasts the ledger's ten minutes, counted on the database clock", async () => {
  const input = action("Synthetic ten minute task");
  const { expiresAt } = await confirmations.review(input);
  const { rows: [{ now }] } = await fixture.admin.query("select extract(epoch from clock_timestamp()) * 1000 as now");
  const lifetime = new Date(expiresAt).getTime() - Number(now);
  expect(lifetime).toBeGreaterThan(9 * 60_000);
  expect(lifetime).toBeLessThanOrEqual(10 * 60_000);
  expect(() => createCrmActionConfirmations({ signingKey, verifyPerson: proof, lifetimeMs: 10 * 60_000 + 1 })).toThrow();
});

it("expires the challenge without leaving temporary database state", async () => {
  const short = createCrmActionConfirmations({ signingKey, verifyPerson: proof, lifetimeMs: 2_000 });
  const input = action("Synthetic expired task");
  const { challenge } = await short.review(input);
  await pause(2_300);
  await expect(short.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 409, details: { reason: "approval_expired" } });
  expect((await fixture.admin.query("select id from ai_tool_approvals where id=$1", [challenge.split(".")[0]])).rowCount).toBe(0);
});

it("refuses execution after the deadline and writes nothing", async () => {
  const short = createCrmActionConfirmations({ signingKey, verifyPerson: proof, lifetimeMs: 2_000 });
  const title = "Synthetic late execution";
  const input = action(title);
  const { challenge } = await short.review(input);
  const { execution } = await short.decide(input, challenge, "approve");
  await pause(2_300);
  await expect(short.execute(input, execution!)).rejects.toMatchObject({ status: 409, details: { reason: "approval_expired" } });
  expect((await fixture.admin.query("select id from crm_tasks where title = $1", [title])).rowCount).toBe(0);
});

it("ignores the app clock when it runs fast or slow", async () => {
  for (const [label, offset] of [["slow", -20 * 60_000], ["fast", 20 * 60_000]] as const) {
    const title = `Synthetic ${label} app clock task`;
    const input = action(title);
    const shifted = Date.now() + offset;
    const clock = vi.spyOn(Date, "now").mockReturnValue(shifted);
    const { challenge } = await confirmations.review(input);
    const { execution } = await confirmations.decide(input, challenge, "approve");
    await confirmations.execute(input, execution!);
    clock.mockRestore();
    expect((await fixture.admin.query("select id from crm_tasks where title = $1", [title])).rowCount).toBe(1);
  }
});

it("rechecks changed labels, stale versions and role downgrades", async () => {
  const person = await createContact(fixture.db, owner, workspaceId, { name: "Synthetic person" });
  const deal = await createDeal(fixture.db, owner, workspaceId, { name: "Synthetic deal", contactId: person.id });
  const stages = (await listPipelines(fixture.db, owner, workspaceId))[0].stages;
  const next = stages.find((stage) => stage.kind === "won")!;
  const input = { ...action("unused"), proposal: { tool: "crm_move_deal", args: { dealId: deal.id, stageId: next.id, version: deal.version } } };
  const before = await confirmations.review(input);
  await updateStage(fixture.db, owner, workspaceId, next.id, { name: "Synthetic renamed", version: next.version });
  // A changed label is told apart from a forgery, so the card can ask for a fresh review.
  await expect(confirmations.decide(input, before.challenge, "approve")).rejects.toMatchObject({ status: 409, details: { reason: "review_changed" } });
  const after = await confirmations.review(input);
  const approval = await confirmations.decide(input, after.challenge, "approve");
  const renamedStage = (await listPipelines(fixture.db, owner, workspaceId))[0].stages.find((stage) => stage.id === next.id)!;
  await updateStage(fixture.db, owner, workspaceId, next.id, { name: "Synthetic changed again", version: renamedStage.version });
  await expect(confirmations.execute(input, approval.execution!)).rejects.toMatchObject({ status: 409, details: { reason: "review_changed" } });
  const beforeMove = await confirmations.review(input);
  await moveDeal(fixture.db, owner, workspaceId, deal.id, { stageId: next.id, version: deal.version });
  await expect(confirmations.decide(input, beforeMove.challenge, "approve")).rejects.toMatchObject({ status: 409 });

  const role = action("Synthetic downgraded task", downgraded);
  const beforeDowngrade = await confirmations.review(role);
  await putMember(fixture.db, owner, workspaceId, email(downgraded), "viewer");
  await expect(confirmations.decide(role, beforeDowngrade.challenge, "approve")).rejects.toMatchObject({ status: 403 });
  await putMember(fixture.db, owner, workspaceId, email(downgraded), "member");
});

it("refuses execution by another person, session or ministry, and after a role downgrade", async () => {
  const title = "Synthetic guarded execution";
  const input = action(title, downgraded);
  const { challenge } = await confirmations.review(input);
  const { execution } = await confirmations.decide(input, challenge, "approve");
  for (const changed of [
    { ...input, request: request(member) },
    { ...input, request: request(downgraded, "another-session") },
    { ...input, workspaceId: otherWorkspace },
    { ...input, proposal: { tool: "crm_create_task", args: { title: "Synthetic other title" } } },
  ]) await expect(confirmations.execute(changed, execution!)).rejects.toMatchObject({ status: 403 });
  getSession.mockResolvedValueOnce(null);
  await expect(confirmations.execute(input, execution!)).rejects.toMatchObject({ status: 401 });
  await putMember(fixture.db, owner, workspaceId, email(downgraded), "viewer");
  await expect(confirmations.execute(input, execution!)).rejects.toMatchObject({ status: 403 });
  await putMember(fixture.db, owner, workspaceId, email(downgraded), "member");
  expect((await fixture.admin.query("select id from crm_tasks where title = $1", [title])).rowCount).toBe(0);
});

// The loser either sees the used approval (409) or a serialization conflict, which the API answers with 409.
// A database error may arrive wrapped (drizzle puts the PostgreSQL error in `cause`).
function refusedAsConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { status, code, cause } = error as { status?: number; code?: string; cause?: unknown };
  return status === 409 || code === "40001" || code === "40P01" || refusedAsConflict(cause);
}
/** Names each losing refusal, so a failed expectation shows what the loser actually got. */
function losers(results: PromiseSettledResult<unknown>[]) {
  return results.filter((result): result is PromiseRejectedResult => result.status === "rejected").map(({ reason }) => {
    if (refusedAsConflict(reason)) return "conflict";
    const { status, code, message, cause } = (reason ?? {}) as { status?: number; code?: string; message?: string; cause?: { code?: string } };
    return `status=${status} code=${code ?? cause?.code} ${message}`;
  });
}

it("keeps review, decision and execution separate and consumes each credential once under concurrency", async () => {
  const title = "Synthetic private title";
  const input = action(title);
  const { challenge } = await confirmations.review(input);
  const id = challenge.split(".")[0];
  const tasks = () => fixture.admin.query("select id from crm_tasks where title = $1", [title]);
  expect((await tasks()).rowCount).toBe(0);
  expect((await fixture.admin.query("select id from ai_tool_approvals where id=$1", [id])).rowCount).toBe(0);
  const decisions = await Promise.allSettled([confirmations.decide(input, challenge, "approve"), confirmations.decide(input, challenge, "approve")]);
  const approvals = decisions.filter((result) => result.status === "fulfilled");
  expect(approvals).toHaveLength(1);
  expect(losers(decisions)).toEqual(["conflict"]);
  expect((await tasks()).rowCount).toBe(0);
  const credential = approvals[0].value.execution!;
  expect(credential).toBeTruthy();
  await expect(executeCrmTool(input.db, member, workspaceId, input.proposal.tool, input.proposal.args, { approvalId: id }))
    .rejects.toMatchObject({ status: 403, details: { reason: "approval_mismatch" } });
  const executions = await Promise.allSettled([confirmations.execute(input, credential), confirmations.execute(input, credential)]);
  expect(executions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(losers(executions)).toEqual(["conflict"]);
  await expect(confirmations.execute(input, credential)).rejects.toMatchObject({ status: 409 });
  expect((await tasks()).rowCount).toBe(1);
  const { rows } = await fixture.admin.query("select action, metadata from audit_logs where target_id=$1 order by created_at, action", [id]);
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row.metadata).toEqual({ tool: "crm_create_task" });
  expect(JSON.stringify(rows)).not.toContain(title);
  await expect(fixture.workerPool.query("select id from ai_tool_approvals")).rejects.toMatchObject({ code: "42501" });
});

it("has no approval or execution entry in the model-facing dispatcher", async () => {
  for (const name of ["crm_create_task", "crm_move_deal", "requestToolApproval", "requestConfirmedToolApproval", "decideToolApproval", "executeCrmTool", "executeConfirmedCrmTool"]) {
    await expect(readModelSafeCrm({ db: fixture.db, userId: member, workspaceId }, name, {})).rejects.toMatchObject({ status: 404 });
  }
});
