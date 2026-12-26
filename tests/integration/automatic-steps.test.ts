import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hc13Fixture } from "./hc13-fixture";
import { getAutomaticSteps, runAutomaticSteps, setAutomaticStep, stopAutomaticSteps, type AutomaticWords } from "../../src/server/automatic-steps";
import { listNotifications, listTasks } from "../../src/server/crm-tasks";
import { assignFollowUpCase, transitionFollowUpCase } from "../../src/server/follow-up-cases";
import { ministryFeed, readMinistryFeed } from "../../src/server/notification-feed";
import { withTenant } from "../../src/server/tenancy";
import { automationSteps, crmNotifications } from "../../src/db/schema";
import { taskQuery } from "../../src/lib/crm-tasks";

vi.mock("server-only", () => ({}));
const words: AutomaticWords = { followUpTask: "Follow up with a new person", thanksTask: "Send a thank-you", thanksTaskBody: "Who gave is in Settings.", reportTitle: (name) => `Report: ${name}`, reportHeadings: ["What happened", "Next steps"] };
let ctx: Awaited<ReturnType<typeof hc13Fixture>>;
const db = () => ctx.f.db;
const run = (user = "d-owner") => runAutomaticSteps(db(), user, ctx.tenantA, words);
const state = () => getAutomaticSteps(db(), "d-owner", ctx.tenantA);
const count = async (table: string, where = "true") => (await ctx.f.admin.query(`select count(*)::int as n from ${table} where tenant_id=$1 and ${where}`, [ctx.tenantA])).rows[0].n as number;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number }) => error.status ?? 500);
const day = (add: number) => new Date(Date.now() + add * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => { ctx = await hc13Fixture({ migrationOwner: true }); }, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await ctx?.f.close(); });

describe("automatic steps (U07)", () => {
  it("is off until an owner or admin turns it on, and nobody else may see or switch it", async () => {
    expect((await state()).steps).toEqual([{ step: "followup_task", enabled: false }, { step: "thanks_task", enabled: false }, { step: "project_report", enabled: false }]);
    await ctx.seedCase();
    await run();
    expect(await count("crm_tasks")).toBe(0);
    for (const person of ["d-member", "d-other"]) {
      expect(await status(getAutomaticSteps(db(), person, ctx.tenantA))).toBe(403);
      expect(await status(setAutomaticStep(db(), person, ctx.tenantA, { step: "followup_task", enabled: true }))).toBe(403);
      expect(await status(stopAutomaticSteps(db(), person, ctx.tenantA))).toBe(403);
    }
    expect(await status(setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "send_message", enabled: true }))).toBe(500);
  });

  it("lets an owner's session read what a helper's cannot", async () => {
    await setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "followup_task", enabled: false });
    expect(await withTenant(db(), "d-owner", ctx.tenantA, "settings:write", (tx) => tx.select().from(automationSteps))).toHaveLength(1);
  });

  it("refuses a helper who holds the Settings right: the screen is for owners and admins", async () => {
    await ctx.f.admin.query("update workspace_members set role_id='collaborator' where tenant_id=$1 and user_id='d-member'", [ctx.tenantA]);
    await ctx.f.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,'d-member','settings','manage','d-owner')", [ctx.tenantA]);
    try {
      expect(await status(getAutomaticSteps(db(), "d-member", ctx.tenantA))).toBe(403);
      expect(await status(setAutomaticStep(db(), "d-member", ctx.tenantA, { step: "followup_task", enabled: true }))).toBe(403);
      expect(await status(stopAutomaticSteps(db(), "d-member", ctx.tenantA))).toBe(403);
      // The database refuses too, whatever the server would say: nothing to read, nothing to write.
      const tenantId = ctx.tenantA;
      expect(await withTenant(db(), "d-member", tenantId, "settings:write", (tx) => tx.select().from(automationSteps))).toEqual([]);
      await expect(withTenant(db(), "d-member", tenantId, "settings:write", (tx) => tx.insert(automationSteps).values({ tenantId, step: "project_report", enabled: false }))).rejects.toThrow();
    } finally {
      await ctx.f.admin.query("delete from workspace_member_access where tenant_id=$1 and user_id='d-member'", [ctx.tenantA]);
      await ctx.f.admin.query("update workspace_members set role_id='member' where tenant_id=$1 and user_id='d-member'", [ctx.tenantA]);
    }
  });

  it("gives each new follow-up one task, leaves older ones alone, and never twice", async () => {
    await setAutomaticStep(db(), "d-admin", ctx.tenantA, { step: "followup_task", enabled: true });
    const fresh = await ctx.seedCase();
    // A member's screen makes nothing.
    await run("d-member");
    expect(await count("crm_tasks")).toBe(0);
    await Promise.all([run(), run("d-admin")]);
    await run();
    expect(await count("crm_tasks")).toBe(1);
    const [task] = (await listTasks(db(), "d-owner", ctx.tenantA, taskQuery.parse({ assignee: "any" }))).tasks;
    expect(task).toMatchObject({ title: "Follow up with a new person", contactId: fresh.contactId });
    const made = (await state()).runs;
    expect(made).toHaveLength(1);
    const person = (await ctx.f.admin.query("select name from contacts where id=$1", [fresh.contactId])).rows[0].name;
    expect(made[0]).toMatchObject({ step: "followup_task", about: person });
    expect(made[0].record).not.toBeNull();
  });

  it("prepares one private report draft, linked to the project, once it has finished", async () => {
    await setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "project_report", enabled: true });
    const project = (await ctx.f.admin.query("select id, name from campaigns where tenant_id=$1 limit 1", [ctx.tenantA])).rows[0];
    // Ended before the step was switched on: left alone.
    await ctx.f.admin.query("update campaigns set start_date=$2, end_date=$2 where id=$1", [project.id, day(-10)]);
    await run();
    expect(await count("docs")).toBe(0);
    // Switched on three days ago, ended yesterday.
    await ctx.f.admin.query("update automation_steps set enabled_at=now() - interval '3 days' where tenant_id=$1 and step='project_report'", [ctx.tenantA]);
    await ctx.f.admin.query("update campaigns set end_date=$2 where id=$1", [project.id, day(-1)]);
    await run();
    await run();
    const rows = (await ctx.f.admin.query("select d.title, d.visibility, l.campaign_id from docs d join campaign_links l on l.doc_id=d.id where d.tenant_id=$1", [ctx.tenantA])).rows;
    expect(rows).toEqual([{ title: `Report: ${project.name}`, visibility: "private", campaign_id: project.id }]);
    const [{ content }] = (await ctx.f.admin.query("select p.content from doc_pages p join docs d on d.id=p.doc_id where d.tenant_id=$1", [ctx.tenantA])).rows;
    expect(content.content.filter((node: { type: string }) => node.type === "heading").map((node: { content: { text: string }[] }) => node.content[0].text)).toEqual(["What happened", "Next steps"]);
    expect((await state()).runs.find((made) => made.step === "project_report")).toMatchObject({ about: project.name });
  });

  it("tells the person a task was made automatically, naming nobody", async () => {
    const assigned = await ctx.seedCase();
    await transitionFollowUpCase(db(), "d-owner", ctx.tenantA, assigned.caseId, { to: "awaiting_assignment", version: 1 });
    await assignFollowUpCase(db(), "d-owner", ctx.tenantA, assigned.caseId, { assigneeId: "d-member", version: 2 });
    await run();
    const [notice] = (await listNotifications(db(), "d-member", ctx.tenantA)).items;
    expect(notice).toMatchObject({ kind: "task_assigned", actorUserId: null, actorName: null });
    expect((await ministryFeed(db(), "d-member", ctx.tenantA)).items.find((item) => item.source === "task")).toMatchObject({ automatic: true });
    // Nobody but an owner or admin may write a notice without a name on it.
    const task = (await ctx.f.admin.query("select id from crm_tasks where tenant_id=$1 limit 1", [ctx.tenantA])).rows[0].id;
    await expect(withTenant(db(), "d-member", ctx.tenantA, "tasks:write", (tx) => tx.insert(crmNotifications).values({ tenantId: ctx.tenantA, recipientUserId: "d-admin", actorUserId: null, kind: "task_assigned", taskId: task }))).rejects.toThrow();
  });

  it("shows a removed record as removed, without its title", async () => {
    await ctx.f.admin.query("update crm_tasks set archived_at=now() where tenant_id=$1", [ctx.tenantA]);
    expect((await state()).runs.find((made) => made.step === "followup_task")!.record).toBeNull();
  });

  it("stops everything at once, and a step turned on again starts from then", async () => {
    expect((await stopAutomaticSteps(db(), "d-admin", ctx.tenantA)).steps.map((step) => step.enabled)).toEqual([false, false, false]);
    const before = await count("crm_tasks");
    await ctx.seedCase();
    await run();
    expect(await count("crm_tasks")).toBe(before);
    await setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "followup_task", enabled: true });
    await run();
    expect(await count("crm_tasks")).toBe(before);
    expect(await count("audit_logs", "action like 'automation.%'")).toBeGreaterThanOrEqual(4);
  });

  let gifts = 0;
  /** A confirmed gift as the ledger holds it, with its giver unless anonymous. */
  async function gift(contactId: string | null, more: { date?: string; correctionOf?: string; reversal?: boolean; reason?: "refunded" | "wrong_amount"; campaignId?: string; imported?: boolean } = {}) {
    const key = `u08-${++gifts}`;
    const { rows: [row] } = await ctx.f.admin.query(`insert into giving_ledger_entries (tenant_id, amount_cents, currency, kind, correction_of, reason, gift_date, campaign_id, confirmed_by, idempotency_key, fingerprint, statement_fingerprint)
      values ($1, $2, 'USD', $3, $4, $5, $6, $7, 'd-owner', $8, $8, $9) returning id`,
      [ctx.tenantA, more.reversal ? -500 : 500, more.reversal ? "reversal" : "gift", more.correctionOf ?? null, more.reversal ? more.reason ?? "refunded" : null, more.date ?? day(0), more.campaignId ?? null, key, more.imported ? "ab".repeat(32) : null]);
    if (contactId) await ctx.f.admin.query("insert into giving_contact_links (tenant_id, entry_id, contact_id, created_by) values ($1, $2, $3, 'd-owner')", [ctx.tenantA, row.id, contactId]);
    return row.id as string;
  }
  const thanks = async () => (await ctx.f.admin.query("select t.title, t.body, t.contact_id, t.assignee_user_id from crm_tasks t join automation_runs r on r.tenant_id=t.tenant_id and r.record_id=t.id where t.tenant_id=$1 and r.step='thanks_task' order by r.ran_at", [ctx.tenantA])).rows;

  it("gives each confirmed gift from a named person one thank-you task, and nothing for the rest", async () => {
    const giver = (await ctx.seedCase()).contactId;
    await gift(giver);
    await setAutomaticStep(db(), "d-admin", ctx.tenantA, { step: "thanks_task", enabled: true });
    // The first gift was already there when the step was switched on; the rest are anonymous, old, refunded, the refund, a correction and a statement import.
    await gift(null);
    await gift(giver, { date: day(-30) });
    const refunded = await gift(giver);
    await gift(giver, { reversal: true, correctionOf: refunded });
    // A gift written down wrongly is taken back and entered again: neither entry is thanked for.
    const wrong = await gift(giver);
    await gift(giver, { reversal: true, correctionOf: wrong, reason: "wrong_amount" });
    await gift(giver, { correctionOf: wrong });
    await gift(giver, { imported: true });
    await run();
    expect(await thanks()).toEqual([]);

    await gift(giver);
    await run("d-member");
    expect(await thanks()).toEqual([]);
    await Promise.all([run(), run("d-admin")]);
    await run();
    expect(await thanks()).toEqual([{ title: "Send a thank-you", body: "Who gave is in Settings.", contact_id: null, assignee_user_id: "d-owner" }]);
    // Who gave is in the history, for those who may read gifts.
    const name = (await ctx.f.admin.query("select name from contacts where id=$1", [giver])).rows[0].name as string;
    const made = (await state()).runs.find((run) => run.step === "thanks_task")!;
    expect(made.about).toBe(name);
    expect(made.record?.href).toContain("/crm/tasks");
    // Members and viewers see the task and nothing about who gave.
    await ctx.f.admin.query("insert into users (id, name, email) values ('d-viewer', 'Viewer', 'd-viewer@example.invalid') on conflict do nothing");
    await ctx.f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, 'd-viewer', 'viewer') on conflict (tenant_id, user_id) do update set role_id='viewer'", [ctx.tenantA]);
    const taskId = (await ctx.f.admin.query("select record_id from automation_runs where tenant_id=$1 and step='thanks_task'", [ctx.tenantA])).rows[0].record_id as string;
    for (const person of ["d-member", "d-viewer"]) {
      const seen = (await listTasks(db(), person, ctx.tenantA, taskQuery.parse({ assignee: "any" }))).tasks.find((task) => task.id === taskId)!;
      expect(seen).toMatchObject({ contactId: null, contactName: null });
      expect(JSON.stringify(seen)).not.toContain(giver);
      expect(JSON.stringify(seen)).not.toContain(name);
      expect(await status(getAutomaticSteps(db(), person, ctx.tenantA))).toBe(403);
    }
  });

  it("asks the project's owner for a gift to their project, when they may see gifts", async () => {
    const giver = (await ctx.seedCase()).contactId;
    const project = (await ctx.f.admin.query("select id from campaigns where tenant_id=$1 limit 1", [ctx.tenantA])).rows[0].id as string;
    await ctx.f.admin.query("update campaigns set owner_user_id='d-admin' where id=$1", [project]);
    await gift(giver, { campaignId: project });
    await run();
    expect((await thanks()).at(-1)).toMatchObject({ assignee_user_id: "d-admin" });
    await ctx.f.admin.query("update campaigns set owner_user_id='d-member' where id=$1", [project]);
    await gift(giver, { campaignId: project });
    await run();
    expect((await thanks()).at(-1)).toMatchObject({ assignee_user_id: "d-owner" });
  });

  it("tells the owner once when a step fails, and again only after it has worked", async () => {
    const giver = (await ctx.seedCase()).contactId;
    const notices = async (user = "d-owner") => (await ministryFeed(db(), user, ctx.tenantA)).items.filter((item) => item.source === "automation");
    const fail = () => ctx.f.admin.query(`create function public.u08_refuse() returns trigger language plpgsql as $$ begin if new.title = 'Send a thank-you' then raise exception 'synthetic'; end if; return new; end $$;
      create trigger u08_refuse before insert on public.crm_tasks for each row execute function public.u08_refuse()`);
    const work = () => ctx.f.admin.query("drop trigger u08_refuse on public.crm_tasks; drop function public.u08_refuse()");
    await gift(giver);
    await fail();
    try {
      await run();
      await run();
    } finally { await work(); }
    expect(await notices()).toMatchObject([{ id: "thanks_task", kind: "step_failed_thanks_task", unread: true }]);
    expect(await notices("d-admin")).toEqual([]);
    await readMinistryFeed(db(), "d-owner", ctx.tenantA, { source: "automation", id: "thanks_task" });
    expect(await notices()).toMatchObject([{ unread: false }]);
    // The gift is still owed: the next run makes its task, and the notice goes.
    await run();
    expect(await notices()).toEqual([]);
    await gift(giver);
    await fail();
    try { await run(); } finally { await work(); }
    expect(await notices()).toMatchObject([{ unread: true }]);
    await setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "thanks_task", enabled: false });
    expect(await notices()).toEqual([]);
  });
});
