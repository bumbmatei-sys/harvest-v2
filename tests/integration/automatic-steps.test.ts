import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hc13Fixture } from "./hc13-fixture";
import { getAutomaticSteps, runAutomaticSteps, setAutomaticStep, stopAutomaticSteps, type AutomaticWords } from "../../src/server/automatic-steps";
import { listNotifications, listTasks } from "../../src/server/crm-tasks";
import { assignFollowUpCase, transitionFollowUpCase } from "../../src/server/follow-up-cases";
import { ministryFeed } from "../../src/server/notification-feed";
import { withTenant } from "../../src/server/tenancy";
import { automationSteps, crmNotifications } from "../../src/db/schema";
import { taskQuery } from "../../src/lib/crm-tasks";

vi.mock("server-only", () => ({}));
const words: AutomaticWords = { followUpTask: "Follow up with a new person", reportTitle: (name) => `Report: ${name}`, reportHeadings: ["What happened", "Next steps"] };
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
    expect((await state()).steps).toEqual([{ step: "followup_task", enabled: false }, { step: "project_report", enabled: false }]);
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
    expect((await stopAutomaticSteps(db(), "d-admin", ctx.tenantA)).steps.map((step) => step.enabled)).toEqual([false, false]);
    const before = await count("crm_tasks");
    await ctx.seedCase();
    await run();
    expect(await count("crm_tasks")).toBe(before);
    await setAutomaticStep(db(), "d-owner", ctx.tenantA, { step: "followup_task", enabled: true });
    await run();
    expect(await count("crm_tasks")).toBe(before);
    expect(await count("audit_logs", "action like 'automation.%'")).toBeGreaterThanOrEqual(4);
  });
});
