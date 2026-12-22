import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { getCampaign, createCampaign, listCampaigns } from "../../src/server/campaigns";
import { setCampaignArchived } from "../../src/server/campaign-wizard";
import { createCampaignTask } from "../../src/server/campaign-boards";
import { getTaskBoard, listTaskCalendar, listTasks, taskBucketCounts, unreadNotificationCount } from "../../src/server/crm-tasks";
import { workspaceHome } from "../../src/server/dashboard-data";
import { taskBoardQuery, taskCalendarQuery, taskQuery } from "../../src/lib/crm-tasks";
import { setChecklistItem } from "../../src/server/campaign-checklist";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { withTenant } from "../../src/server/tenancy";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

// 0284: owners and admins archive and restore a project; an archived one keeps its progress and its status.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenantA: string, tenantB: string, campaignA: string, campaignB: string;
const input = { name: "Synthetic summer outreach", type: "local_outreach" };
const row = async (id: string) => (await fixture.admin.query("select status, archived_at from campaigns where id=$1", [id])).rows[0];
beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values(["owner-a", "owner-b", "admin-a", "member-a", "viewer-a"].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenantA = (await createWorkspace(fixture.db, "owner-a", "Archive A")).tenantId;
  tenantB = (await createWorkspace(fixture.db, "owner-b", "Archive B")).tenantId;
  for (const [user, role] of [["admin-a", "admin"], ["member-a", "member"], ["viewer-a", "viewer"]] as const) await putMember(fixture.db, "owner-a", tenantA, `${user}@example.invalid`, role);
  campaignA = (await createCampaign(fixture.db, "owner-a", tenantA, input, "a")).id;
  campaignB = (await createCampaign(fixture.db, "owner-b", tenantB, input, "b")).id;
  await setChecklistItem(fixture.db, "owner-a", tenantA, campaignA, { item: "confirm_venues", done: true });
});
afterAll(async () => { await fixture?.close(); });

describe("archive and restore a project", () => {
  it("lets an admin archive it, keeps it under Completed with its progress, and restores it", async () => {
    await setCampaignArchived(fixture.db, "admin-a", tenantA, campaignA, { archived: true });
    expect((await row(campaignA)).archived_at).not.toBeNull();
    expect((await listCampaigns(fixture.db, "owner-a", tenantA)).campaigns).toEqual([]);
    expect((await listCampaigns(fixture.db, "owner-a", tenantA, 1, { completed: true })).campaigns)
      .toMatchObject([{ id: campaignA, progress: { done: 1 } }]);
    expect((await getCampaign(fixture.db, "viewer-a", tenantA, campaignA)).archivedAt).not.toBeNull();
    await setCampaignArchived(fixture.db, "owner-a", tenantA, campaignA, { archived: false });
    expect((await listCampaigns(fixture.db, "owner-a", tenantA)).campaigns.map((item) => item.id)).toEqual([campaignA]);
    expect((await fixture.admin.query("select action from audit_logs where target_id=$1 and action in ('campaign.archive','campaign.restore') order by created_at", [campaignA])).rows)
      .toEqual([{ action: "campaign.archive" }, { action: "campaign.restore" }]);
  });
  it("refuses members, viewers and other ministries, in the service and in the database", async () => {
    for (const user of ["member-a", "viewer-a"]) {
      await expect(setCampaignArchived(fixture.db, user, tenantA, campaignA, { archived: true })).rejects.toMatchObject({ status: 403 });
      // Past the service: row security matches no row for them.
      const result = await withTenant(fixture.db, user, tenantA, "campaigns:read", (tx) => tx.execute(sql`update campaigns set archived_at = now() where id = ${campaignA}::uuid returning id`));
      expect(result.rows).toEqual([]);
    }
    await expect(setCampaignArchived(fixture.db, "owner-a", tenantA, campaignB, { archived: true })).rejects.toMatchObject({ status: 404 });
    const foreign = await withTenant(fixture.db, "owner-a", tenantA, "campaigns:activate", (tx) => tx.execute(sql`update campaigns set archived_at = now() where id = ${campaignB}::uuid returning id`));
    expect(foreign.rows).toEqual([]);
    expect((await row(campaignA)).archived_at).toBeNull();
    expect((await row(campaignB)).archived_at).toBeNull();
  });
  it("hides its tasks from Tasks, the calendar, reminders and Home until it is restored", async () => {
    await createCampaignTask(fixture.db, "owner-a", tenantA, campaignA, { board: "general", title: "Book the hall", assigneeId: "owner-a", dueDate: "2020-01-01" });
    const seen = async () => ({
      list: (await listTasks(fixture.db, "owner-a", tenantA, taskQuery.parse({}))).total,
      overdue: (await taskBucketCounts(fixture.db, "owner-a", tenantA, taskQuery.parse({}))).overdue,
      board: (await getTaskBoard(fixture.db, "owner-a", tenantA, taskBoardQuery.parse({}))).columns.reduce((sum, column) => sum + column.total, 0),
      calendar: (await listTaskCalendar(fixture.db, "owner-a", tenantA, taskCalendarQuery.parse({ from: "2019-12-25", to: "2020-01-07" }))).tasks.length,
      reminders: (await unreadNotificationCount(fixture.db, "owner-a", tenantA)).unread,
      home: (await workspaceHome(fixture.db, "owner-a", tenantA, new Date(), ["tasks"])).tasks?.length,
    });
    const all = { list: 1, overdue: 1, board: 1, calendar: 1, reminders: 1, home: 1 };
    expect(await seen()).toEqual(all);
    await setCampaignArchived(fixture.db, "owner-a", tenantA, campaignA, { archived: true });
    expect(await seen()).toEqual({ list: 0, overdue: 0, board: 0, calendar: 0, reminders: 0, home: 0 });
    await setCampaignArchived(fixture.db, "owner-a", tenantA, campaignA, { archived: false });
    expect(await seen()).toEqual(all);
  });
  it("freezes the status of an archived project and still grants no other column", async () => {
    await setCampaignArchived(fixture.db, "owner-a", tenantA, campaignA, { archived: true });
    try {
      await expect(withTenant(fixture.db, "owner-a", tenantA, "campaigns:activate", (tx) => tx.execute(sql`update campaigns set status = 'active' where id = ${campaignA}::uuid`)))
        .rejects.toMatchObject({ cause: { code: "23514" } });
      await expect(withTenant(fixture.db, "owner-a", tenantA, "campaigns:activate", (tx) => tx.execute(sql`update campaigns set name = 'x' where id = ${campaignA}::uuid`)))
        .rejects.toMatchObject({ cause: { code: "42501" } });
      expect((await row(campaignA)).status).toBe("draft");
    } finally {
      await setCampaignArchived(fixture.db, "owner-a", tenantA, campaignA, { archived: false });
    }
  });
});
