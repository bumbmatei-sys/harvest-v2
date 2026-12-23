import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users, workspaceMembers } from "../../src/db/schema";
import { insertCampaign } from "../../src/server/campaigns";
import { changeCampaignReport, getCampaignReport } from "../../src/server/campaign-report";
import { createCampaignTask } from "../../src/server/campaign-boards";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// U07: a project report is drafted, reviewed and finished; its figures come from the project's records and money raised is for owners and admins.
const owner = "report-owner", member = "report-member", viewer = "report-viewer", outsider = "report-outsider";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, project: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, member, viewer, outsider].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Report fixture", "ministry_nonprofit")).tenantId;
  await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1,$2,'member'), ($1,$3,'viewer')", [tenant, member, viewer]);
  project = (await withTenant(f.db, owner, tenant, "campaigns:write", (tx, id) => insertCampaign(tx, owner, id, { name: "Report project", type: "custom_project" }, "report-project"))).id;
  await createCampaignTask(f.db, owner, tenant, project, { title: "Done thing", board: "general", status: "done" });
  await createCampaignTask(f.db, owner, tenant, project, { title: "Open thing", board: "general", status: "todo" });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("goes from draft through review to a finished version that keeps its figures", async () => {
  expect(await getCampaignReport(f.db, owner, tenant, project)).toMatchObject({ open: null, finished: [], write: true, finish: true });
  await changeCampaignReport(f.db, member, tenant, project, { action: "start" });
  const started = await changeCampaignReport(f.db, member, tenant, project, { action: "start" });
  expect(started.open).toMatchObject({ version: 1, status: "draft", figures: { tasks: { done: 1, total: 2 } }, raised: null });
  expect(await getCampaignReport(f.db, viewer, tenant, project)).toMatchObject({ open: null, write: false });
  await expect(changeCampaignReport(f.db, viewer, tenant, project, { action: "start" })).rejects.toMatchObject({ status: 403 });
  await expect(changeCampaignReport(f.db, member, tenant, project, { action: "finish", revision: 1 })).rejects.toMatchObject({ status: 403 });
  await expect(changeCampaignReport(f.db, owner, tenant, project, { action: "finish", revision: 1 })).rejects.toMatchObject({ status: 409 });
  const sent = await changeCampaignReport(f.db, member, tenant, project, { action: "submit", revision: 1, summary: "What happened." });
  expect(sent.open).toMatchObject({ status: "review", summary: "What happened.", revision: 2 });
  await expect(changeCampaignReport(f.db, member, tenant, project, { action: "save", revision: 2, summary: "Changed" })).rejects.toMatchObject({ status: 409 });
  const done = await changeCampaignReport(f.db, owner, tenant, project, { action: "finish", revision: 2 });
  expect(done.open).toBeNull();
  expect(done.finished).toMatchObject([{ version: 1, status: "finished", summary: "What happened.", figures: { tasks: { done: 1, total: 2 } }, raised: { raisedCents: "0" } }]);
  await createCampaignTask(f.db, owner, tenant, project, { title: "Later thing", board: "general", status: "todo" });
  const seen = await getCampaignReport(f.db, viewer, tenant, project);
  expect(seen.finished[0]).toMatchObject({ figures: { tasks: { total: 2 } }, raised: null });
  // The database itself refuses a change to a finished report, and money to anyone but owners and admins.
  const direct = await withTenant(f.db, owner, tenant, "campaigns:write", (tx) => tx.execute(sql`update campaign_reports set summary = 'x' where campaign_id = ${project} returning id`));
  expect(direct.rows).toEqual([]);
  const money = await withTenant(f.db, member, tenant, "campaigns:read", (tx) => tx.execute(sql`select * from campaign_report_money`));
  expect(money.rows).toEqual([]);
  expect((await changeCampaignReport(f.db, owner, tenant, project, { action: "start" })).open).toMatchObject({ version: 2, figures: { tasks: { total: 3 } } });
  await expect(getCampaignReport(f.db, outsider, tenant, project)).rejects.toMatchObject({ status: 403 });
});
