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
  otherWorkspace = (await createWorkspace(fixture.db, owner, "Synthetic other ministry")).tenantId;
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
  vi.stubEnv("NODE_ENV", "production");
  await expect(confirmations.review(input)).rejects.toMatchObject({ status: 404 });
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

it("expires the challenge without leaving temporary database state", async () => {
  const input = action("Synthetic expired task");
  const { challenge, expiresAt } = await confirmations.review(input);
  vi.spyOn(Date, "now").mockReturnValue(new Date(expiresAt).getTime());
  await expect(confirmations.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 409, details: { reason: "approval_expired" } });
  expect((await fixture.admin.query("select id from ai_tool_approvals where id=$1", [challenge.split(".")[0]])).rowCount).toBe(0);
});

it("uses the database clock for the deadline when the app clock runs slow", async () => {
  const input = action("Synthetic slow clock task");
  const realNow = Date.now();
  // The app clock is two minutes and a second behind, so the signed deadline has already passed on the database clock.
  const slow = vi.spyOn(Date, "now").mockReturnValue(realNow - 121_000);
  const { challenge } = await confirmations.review(input);
  await expect(confirmations.decide(input, challenge, "approve")).rejects.toMatchObject({ status: 409, details: { reason: "approval_expired" } });
  slow.mockRestore();
  expect((await fixture.admin.query("select id from ai_tool_approvals where id=$1", [challenge.split(".")[0]])).rowCount).toBe(0);
});

it("rechecks changed labels, stale versions and role downgrades", async () => {
  const person = await createContact(fixture.db, owner, workspaceId, { name: "Synthetic person" });
  const deal = await createDeal(fixture.db, owner, workspaceId, { name: "Synthetic deal", contactId: person.id });
  const stages = (await listPipelines(fixture.db, owner, workspaceId))[0].stages;
  const next = stages.find((stage) => stage.kind === "won")!;
  const input = { ...action("unused"), proposal: { tool: "crm_move_deal", args: { dealId: deal.id, stageId: next.id, version: deal.version } } };
  const before = await confirmations.review(input);
  await updateStage(fixture.db, owner, workspaceId, next.id, { name: "Synthetic renamed", version: next.version });
  await expect(confirmations.decide(input, before.challenge, "approve")).rejects.toMatchObject({ status: 403 });
  const after = await confirmations.review(input);
  const approval = await confirmations.decide(input, after.challenge, "approve");
  const renamedStage = (await listPipelines(fixture.db, owner, workspaceId))[0].stages.find((stage) => stage.id === next.id)!;
  await updateStage(fixture.db, owner, workspaceId, next.id, { name: "Synthetic changed again", version: renamedStage.version });
  await expect(confirmations.execute(input, approval.execution!)).rejects.toMatchObject({ status: 403 });
  const beforeMove = await confirmations.review(input);
  await moveDeal(fixture.db, owner, workspaceId, deal.id, { stageId: next.id, version: deal.version });
  await expect(confirmations.decide(input, beforeMove.challenge, "approve")).rejects.toMatchObject({ status: 409 });

  const role = action("Synthetic downgraded task", downgraded);
  const beforeDowngrade = await confirmations.review(role);
  await putMember(fixture.db, owner, workspaceId, email(downgraded), "viewer");
  await expect(confirmations.decide(role, beforeDowngrade.challenge, "approve")).rejects.toMatchObject({ status: 403 });
});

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
  expect((await tasks()).rowCount).toBe(0);
  const credential = approvals[0].value.execution!;
  expect(credential).toBeTruthy();
  await expect(executeCrmTool(input.db, member, workspaceId, input.proposal.tool, input.proposal.args, { approvalId: id }))
    .rejects.toMatchObject({ status: 403, details: { reason: "approval_mismatch" } });
  const executions = await Promise.allSettled([confirmations.execute(input, credential), confirmations.execute(input, credential)]);
  expect(executions.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  await expect(confirmations.execute(input, credential)).rejects.toMatchObject({ status: 409 });
  expect((await tasks()).rowCount).toBe(1);
  const { rows } = await fixture.admin.query("select action, metadata from audit_logs where target_id=$1 order by created_at, action", [id]);
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row.metadata).toEqual({ tool: "crm_create_task" });
  expect(JSON.stringify(rows)).not.toContain(title);
  await expect(fixture.workerPool.query("select id from ai_tool_approvals")).rejects.toMatchObject({ code: "42501" });
});

it("has no approval or execution entry in the model-facing dispatcher", async () => {
  for (const name of ["crm_create_task", "crm_move_deal", "requestToolApproval", "decideToolApproval", "executeCrmTool"]) {
    await expect(readModelSafeCrm({ db: fixture.db, userId: member, workspaceId }, name, {})).rejects.toMatchObject({ status: 404 });
  }
});
