import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { hc13Fixture } from "./hc13-fixture";
import { answerMinistryQuestion, askFollowUpOffer, followUpOffers, myMinistryQuestions } from "../../src/server/follow-up-offers";
import { assignFollowUpCase, planFollowUpCase, transitionFollowUpCase } from "../../src/server/follow-up-cases";
import { setCampaignArchived } from "../../src/server/campaign-wizard";
import { sql } from "drizzle-orm";
import { withUser } from "../../src/server/tenancy";

import { inviteToServe } from "../../src/server/serving";
import { listWaiting } from "../../src/server/waiting";
vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-serving-test-secret-0123456789";
let ctx: Awaited<ReturnType<typeof hc13Fixture>>;
beforeAll(async () => { ctx = await hc13Fixture({ migrationOwner: true }); }, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await ctx?.f.close(); });
const db = () => ctx.f.db;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));

/** A case whose response belongs to an account, as a verified claim would leave it. */
async function claimed(person: string) {
  const c = await ctx.seedCase();
  await ctx.f.admin.query("insert into users (id, name, email, email_verified) values ($1, $1, $1 || '@example.test', true) on conflict do nothing", [person]);
  await ctx.f.admin.query("alter table connect_response_subjects disable trigger user");
  try { await ctx.f.admin.query("insert into connect_response_subjects (tenant_id, response_id, user_id) values ($1, $2, $3)", [ctx.tenantA, c.response, person]); }
  finally { await ctx.f.admin.query("alter table connect_response_subjects enable trigger user"); }
  return c;
}
async function community(name: string) {
  const id = (await ctx.f.admin.query(`insert into communities (tenant_id, slug, name, status, visibility, pricing) values ($1, $2, $3, 'published', 'listed', 'free') returning id`,
    [ctx.tenantA, name.toLowerCase().replaceAll(" ", "-"), name])).rows[0].id as string;
  return id;
}

it("asks once, only the person answers, and a No is final", async () => {
  const c = await claimed("offer-person"), group = await community("Offer Fellowship"), second = await community("Second Fellowship");
  const before = await followUpOffers(db(), "d-owner", ctx.tenantA, c.caseId);
  expect(before.canAsk).toBe(true);
  expect(before.targets.map((item) => item.id)).toContain(group);
  const ask = (user: string, targetId = group, caseId = c.caseId) => askFollowUpOffer(db(), user, ctx.tenantA, caseId, { kind: "community", targetId });
  expect(await status(ask("d-member"))).toBe(403);
  expect(await status(ask("d-viewer"))).toBe(403);
  expect(await status(ask("d-other"))).toBe(403);
  const made = await ask("d-owner");
  expect(await status(ask("d-owner"))).toBe(409);
  const mine = await myMinistryQuestions(db(), "offer-person");
  expect(mine).toEqual([{ id: made.id, kind: "community", title: "Offer Fellowship", ministry: expect.any(String) }]);
  // Somebody else sees nothing and cannot answer it.
  expect(await myMinistryQuestions(db(), "d-owner")).toEqual([]);
  expect(await status(answerMinistryQuestion(db(), "d-owner", { id: made.id, yes: true }))).toBe(404);
  expect(await answerMinistryQuestion(db(), "offer-person", { id: made.id, yes: false })).toEqual({ path: null });
  expect(await status(answerMinistryQuestion(db(), "offer-person", { id: made.id, yes: true }))).toBe(404);
  expect(await status(ask("d-owner"))).toBe(409);
  const after = await followUpOffers(db(), "d-owner", ctx.tenantA, c.caseId);
  expect(after.offers).toEqual([expect.objectContaining({ id: made.id, status: "no" })]);
  expect(after.targets.map((item) => item.id)).not.toContain(group);
  // A yes returns where it is; it joins nothing.
  const other = await ask("d-owner", second);
  expect(await answerMinistryQuestion(db(), "offer-person", { id: other.id, yes: true })).toEqual({ path: "/communities/second-fellowship" });
  expect((await ctx.f.admin.query("select count(*)::int as n from community_memberships where user_id = 'offer-person'")).rows[0].n).toBe(0);
});

it("lets the assigned member ask, and takes an unanswered question back when the person withdraws", async () => {
  const c = await claimed("offer-person-2"), group = await community("Third Fellowship");
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
  await askFollowUpOffer(db(), "d-member", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  expect(await myMinistryQuestions(db(), "offer-person-2")).toHaveLength(1);
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "withdrawn", version: 3 });
  expect(await myMinistryQuestions(db(), "offer-person-2")).toEqual([]);
});

it("asks nobody without an account, and the application cannot read the table", async () => {
  const c = await ctx.seedCase(), group = await community("Fourth Fellowship");
  expect((await followUpOffers(db(), "d-owner", ctx.tenantA, c.caseId)).canAsk).toBe(false);
  expect(await status(askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group }))).toBe(409);
  await expect(ctx.f.db.execute("select * from followup_offers")).rejects.toThrow();
});

it("ends every waiting question when follow-up consent is withdrawn, even on a closed case", async () => {
  const c = await claimed("offer-person-3"), group = await community("Closed Fellowship");
  const made = await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "attempted", version: 3 });
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "connected", version: 4 });
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "closed", version: 5 });
  // Closing a case normally leaves the question open.
  expect(await myMinistryQuestions(db(), "offer-person-3")).toHaveLength(1);
  await ctx.withdrawCrm(c.contactId);
  expect((await ctx.caseRow(c.caseId))?.state).toBe("closed");
  expect(await myMinistryQuestions(db(), "offer-person-3")).toEqual([]);
  expect(await status(answerMinistryQuestion(db(), "offer-person-3", { id: made.id, yes: true }))).toBe(404);
  expect((await followUpOffers(db(), "d-owner", ctx.tenantA, c.caseId)).offers).toEqual([expect.objectContaining({ status: "withdrawn" })]);
});

it("hides a question whose thing is no longer published, and tells the staff", async () => {
  const c = await claimed("offer-person-4"), group = await community("Passing Fellowship");
  const made = await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  await ctx.f.admin.query("update communities set status = 'archived' where id = $1", [group]);
  expect(await myMinistryQuestions(db(), "offer-person-4")).toEqual([]);
  expect(await status(answerMinistryQuestion(db(), "offer-person-4", { id: made.id, yes: true }))).toBe(404);
  expect((await followUpOffers(db(), "d-owner", ctx.tenantA, c.caseId)).offers).toEqual([expect.objectContaining({ status: "unavailable" })]);
});

it("shows an assigned member only the answers of their own cases", async () => {
  const c = await claimed("offer-person-5"), group = await community("Owner Fellowship");
  await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  const other = await claimed("offer-person-5");
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, other.caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(db(), "d-owner", ctx.tenantA, other.caseId, { assigneeId: "d-member", version: 2 });
  const seen = await followUpOffers(db(), "d-member", ctx.tenantA, other.caseId);
  expect(seen.offers).toEqual([]);
  expect(seen.targets.map((item) => item.id)).not.toContain(group);
  expect((await followUpOffers(db(), "d-owner", ctx.tenantA, other.caseId)).offers).toHaveLength(1);
});

it("keeps an open case workable after its project is archived (WF-01)", async () => {
  const c = await ctx.seedCase();
  const campaign = (await ctx.f.admin.query("select campaign_id from followup_cases where id = $1", [c.caseId])).rows[0].campaign_id as string;
  await setCampaignArchived(db(), "d-owner", ctx.tenantA, campaign, { archived: true });
  try {
    await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
    await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
    await planFollowUpCase(db(), "d-member", ctx.tenantA, c.caseId, { dueOn: "2027-02-01", nextAction: "meet", version: 3 });
    expect((await ctx.caseRow(c.caseId))?.state).toBe("assigned");
  } finally { await setCampaignArchived(db(), "d-owner", ctx.tenantA, campaign, { archived: false }); }
});

it("lets the newest consent decide: a fresh grant after a withdrawal allows questions again", async () => {
  const c = await claimed("offer-person-6"), group = await community("Returning Fellowship");
  const ask = (caseId: string) => askFollowUpOffer(db(), "d-owner", ctx.tenantA, caseId, { kind: "community", targetId: group });
  const made = await ask(c.caseId);
  await ctx.withdrawCrm(c.contactId);
  expect(await status(ask(c.caseId))).toBe(409);
  // The No was given some minutes ago; the fixture dates a response's consent one minute back.
  await ctx.f.admin.query("alter table contact_consents disable trigger user");
  try { await ctx.f.admin.query("update contact_consents set occurred_at = now() - interval '10 minutes' where contact_id = $1 and status = 'withdrawn'", [c.contactId]); }
  finally { await ctx.f.admin.query("alter table contact_consents enable trigger user"); }
  // A new verified response of the same account, with its own consent, given after the withdrawal.
  const fresh = await claimed("offer-person-6");
  const again = await ask(fresh.caseId);
  expect(again.id).toBe(made.id);
  expect(await myMinistryQuestions(db(), "offer-person-6")).toHaveLength(1);
});

it("keeps a No against an older yes that is written down afterwards", async () => {
  const c = await claimed("offer-person-7"), group = await community("Older Answer Fellowship");
  const ask = (caseId: string) => askFollowUpOffer(db(), "d-owner", ctx.tenantA, caseId, { kind: "community", targetId: group });
  await ctx.withdrawCrm(c.contactId);
  // A second record of the same account whose yes was given before the No and recorded after it, as claiming an older form answer does.
  const older = await claimed("offer-person-7");
  await ctx.f.admin.query("alter table contact_consents disable trigger user");
  try { await ctx.f.admin.query("update contact_consents set occurred_at = now() - interval '2 days', recorded_at = clock_timestamp() where contact_id = $1 and status = 'granted'", [older.contactId]); }
  finally { await ctx.f.admin.query("alter table contact_consents enable trigger user"); }
  expect((await followUpOffers(db(), "d-owner", ctx.tenantA, older.caseId)).canAsk).toBe(false);
  expect(await status(ask(older.caseId))).toBe(409);
});

it("is in the person's own copy, and goes with their account", async () => {
  const c = await claimed("offer-person-copy"), group = await community("Copy Fellowship");
  await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  const run = async (query: ReturnType<typeof sql>) => (await withUser(db(), "offer-person-copy", (tx) => tx.execute<{ v: unknown }>(query))).rows[0].v;
  expect(JSON.stringify(await run(sql`select public.account_export() as v`))).toContain("Copy Fellowship");
  expect(await run(sql`select public.account_delete('DELETE') as v`)).toMatchObject({ outcome: "deleted" });
  expect((await ctx.f.admin.query("select count(*)::int as n from followup_offers where user_id = 'offer-person-copy'")).rows[0].n).toBe(0);
});

it("lists what is waiting for an answer, each kind only for who may already see it", async () => {
  const c = await claimed("offer-person-8"), group = await community("Waiting Fellowship");
  await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  await ctx.f.admin.query("insert into workspace_invitations (tenant_id, email, role, token_hash, created_by) values ($1,'waiting-staff@example.invalid','member',repeat('b',64),'d-owner')", [ctx.tenantA]);
  const team = (await ctx.f.admin.query("insert into volunteer_roles (tenant_id, name, department) values ($1,'Waiting team','volunteers') returning id", [ctx.tenantA])).rows[0].id as string;
  await inviteToServe(db(), "d-owner", ctx.tenantA, { roleId: team, email: "waiting-helper@example.invalid" }, async () => {});
  const about = async (user: string) => (await listWaiting(db(), user, ctx.tenantA)).filter((row) => ["Waiting Fellowship", "Waiting team", "member"].includes(row.about)).map((row) => [row.kind, row.name]);
  const contact = (await ctx.f.admin.query("select name from contacts where id=$1", [c.contactId])).rows[0].name as string;
  expect(await about("d-owner")).toEqual([["serving", "waiting-helper@example.invalid"], ["team", "waiting-staff@example.invalid"], ["question", contact]]);
  // A member who does not look after the case sees none of it; after it is theirs, only the question.
  expect(await about("d-member")).toEqual([]);
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
  expect((await about("d-member")).map(([kind]) => kind)).toEqual(["question"]);
  expect(await about("d-viewer")).toEqual([]);
  expect(await about("d-other")).toEqual([]);
  // An answer ends the wait.
  const [question] = await myMinistryQuestions(db(), "offer-person-8");
  await answerMinistryQuestion(db(), "offer-person-8", { id: question.id, yes: false });
  expect((await about("d-owner")).map(([kind]) => kind)).toEqual(["serving", "team"]);
});

it("chooses a member's own questions before it takes the newest ones", async () => {
  const c = await claimed("offer-person-9"), group = await community("Buried Fellowship");
  await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
  await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
  await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  // Two hundred newer questions on a case nobody looks after.
  const other = await claimed("offer-person-10");
  await ctx.f.admin.query("alter table followup_offers disable trigger user");
  try {
    for (let n = 0; n < 200; n += 1) await ctx.f.admin.query(`insert into followup_offers (tenant_id, case_id, user_id, kind, target_id, title, path, ministry, created_by, created_at)
      values ($1, $2, 'offer-person-10', 'community', $3, 'Newer', '/communities/newer', 'Ministry', 'd-owner', now() + interval '1 hour')`, [ctx.tenantA, other.caseId, await community(`Newer ${n}`)]);
  } finally { await ctx.f.admin.query("alter table followup_offers enable trigger user"); }
  expect((await listWaiting(db(), "d-member", ctx.tenantA)).filter((row) => row.kind === "question").map((row) => row.about)).toContain("Buried Fellowship");
});

it("asks nothing while the ministry is closing, and the question is back when it is kept", async () => {
  const c = await claimed("offer-person-closing"), group = await community("Closing Fellowship");
  const made = await askFollowUpOffer(db(), "d-owner", ctx.tenantA, c.caseId, { kind: "community", targetId: group });
  await ctx.f.admin.query("insert into ministry_closings (tenant_id) values ($1)", [ctx.tenantA]);
  try {
    expect(await myMinistryQuestions(db(), "offer-person-closing")).toEqual([]);
    expect(await status(answerMinistryQuestion(db(), "offer-person-closing", { id: made.id, yes: true }))).toBe(404);
  } finally {
    await ctx.f.admin.query("delete from ministry_closings where tenant_id = $1", [ctx.tenantA]);
  }
  expect(await myMinistryQuestions(db(), "offer-person-closing")).toHaveLength(1);
});
