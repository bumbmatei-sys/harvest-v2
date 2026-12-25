import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hc13Fixture } from "./hc13-fixture";
import { assignFollowUpCase, followUpPlans, listFollowUpCases, planFollowUpCase, transitionFollowUpCase } from "../../src/server/follow-up-cases";

vi.mock("server-only", () => ({}));
let ctx: Awaited<ReturnType<typeof hc13Fixture>>;
beforeAll(async () => { ctx = await hc13Fixture({ migrationOwner: true }); }, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await ctx?.f.close(); });
const db = () => ctx.f.db;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));
const plan = (user: string, caseId: string, version: number, dueOn: string | null = "2027-01-05", nextAction: string | null = "call") => planFollowUpCase(db(), user, ctx.tenantA, caseId, { dueOn, nextAction, version });

const planned = async (user: string, caseId: string) => (await followUpPlans(db(), user, ctx.tenantA, [caseId])).get(caseId);

describe("searching the follow-up list by name", () => {
  it("looks through every case the caller may see, past the first page, and tells others nothing", async () => {
    const first = await ctx.seedCase(), second = await ctx.seedCase();
    const nameOf = async (contactId: string) => (await ctx.f.admin.query("select name from contacts where id=$1", [contactId])).rows[0].name as string;
    const contactOf = async (caseId: string) => (await ctx.caseRow(caseId))!.contact_id as string;
    const wanted = await nameOf(await contactOf(second.caseId));
    const found = async (user: string, q: string) => (await listFollowUpCases(db(), user, ctx.tenantA, { q, limit: 1 })).items.map((item) => item.id);
    expect(await found("d-owner", wanted.toUpperCase())).toEqual([second.caseId]);
    expect(await found("d-owner", "%")).toEqual([]);
    // A member searches only the cases assigned to them.
    expect(await found("d-member", wanted)).toEqual([]);
    await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, first.caseId, { to: "awaiting_assignment", version: 1 });
    await assignFollowUpCase(db(), "d-owner", ctx.tenantA, first.caseId, { assigneeId: "d-member", version: 2 });
    expect(await found("d-member", await nameOf(await contactOf(first.caseId)))).toEqual([first.caseId]);
    expect(await status(found("d-viewer", wanted))).toBe(403);
  });
});

describe("the next step of a follow-up case (U07-07)", () => {
  it("is set and cleared by an owner or the assigned member, and by nobody else", async () => {
    const c = await ctx.seedCase();
    // Unassigned: a member has no case of their own yet.
    expect(await status(plan("d-member", c.caseId, 1))).toBe(403);
    await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "awaiting_assignment", version: 1 });
    await assignFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { assigneeId: "d-member", version: 2 });
    expect(await plan("d-member", c.caseId, 3)).toEqual({ dueOn: "2027-01-05", nextAction: "call", version: 4 });
    expect(await planned("d-member", c.caseId)).toEqual({ dueOn: "2027-01-05", nextAction: "call" });
    // State and person stay; the version moves, so someone working from the old one is told it changed.
    expect(await ctx.caseRow(c.caseId)).toMatchObject({ state: "assigned", assignee_id: "d-member", version: 4 });
    expect(await status(plan("d-owner", c.caseId, 3, null, null))).toBe(409);
    await plan("d-owner", c.caseId, 4, null, null);
    expect(await planned("d-owner", c.caseId)).toEqual({ dueOn: null, nextAction: null });
    expect(await status(plan("d-viewer", c.caseId, 5))).toBe(403);
    expect(await status(plan("d-other", c.caseId, 5))).toBe(403);
    expect(await status(plan("d-owner", c.caseId, 2))).toBe(409);
    expect(await status(plan("d-owner", c.caseId, 5, "soon"))).toBe(400);
    expect(await status(plan("d-owner", c.caseId, 5, null, "write a letter"))).toBe(400);
    const audit = (await ctx.f.admin.query("select count(*)::int as n from audit_logs where action='followup.case.plan' and target_id=$1", [c.caseId])).rows[0].n;
    expect(audit).toBe(2);
  });

  it("leaves a finished case alone, and the application cannot write the columns itself", async () => {
    const c = await ctx.seedCase();
    await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, c.caseId, { to: "withdrawn", version: 1 });
    expect(await status(plan("d-owner", c.caseId, 2))).toBe(409);
    await expect(ctx.f.db.execute("update followup_cases set next_action='call'")).rejects.toThrow();
  });
});
