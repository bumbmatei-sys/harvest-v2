import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { getCampaignBoards, createCampaignMilestone, createCampaignTask, updateCampaignTask } from "../../src/server/campaign-boards";
import { measureMeter } from "../../src/server/plans";
import { withTenant } from "../../src/server/tenancy";

it("moves campaign history once under a restricted owner, retaining project, milestone and actor IDs", async () => {
  const tenant = randomUUID(), campaign = randomUUID(), board = randomUUID(), milestone = randomUUID(), task = randomUUID();
  const f = await testDatabase({ migrationOwner: true, beforeSharedTasksMigration: async db => {
    await db.query("insert into users(id,name,email) values ('actor','Actor','actor@example.invalid')");
    await db.query("insert into workspaces(tenant_id,name,created_by) values ($1,'Synthetic','actor')", [tenant]);
    await db.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,'actor','owner')", [tenant]);
    await db.query(`insert into campaigns(tenant_id,id,owner_user_id,type,name,idempotency_key,fingerprint)
      values ($1,$2,'actor','conference','Example','seed',repeat('a',64))`, [tenant,campaign]);
    await db.query("insert into campaign_boards(tenant_id,campaign_id,id,department,created_by) values ($1,$2,$3,'general','actor')", [tenant,campaign,board]);
    await db.query(`insert into campaign_milestones(tenant_id,campaign_id,board_id,id,title,created_by,reached_at,reached_by)
      values ($1,$2,$3,$4,'Launch','actor',now(),'actor')`, [tenant,campaign,board,milestone]);
    await db.query(`insert into campaign_tasks(tenant_id,campaign_id,board_id,milestone_id,id,title,notes,created_by,status,position,assignee_id,due_date,version)
      values ($1,$2,$3,$4,$5,'Example','History','actor','in_progress',7,'actor','2027-01-05',4)`, [tenant,campaign,board,milestone,task]);
    await db.query("insert into campaign_boards(tenant_id,campaign_id,id,department,created_by) values ($1,$2,gen_random_uuid(),'prayer_intercession','actor')", [tenant,campaign]);
    await db.query(`insert into campaign_drafts(tenant_id,id,created_by,client_key,status,version,current_step,type,name,departments,budget,outreach,campaign_id,finished_at)
      values ($1,gen_random_uuid(),'actor','seed-draft','finished',1,1,'conference','Example',array['volunteers'],'{}','{}',$2,now())`, [tenant,campaign]);
  } });
  try {
    const { rows } = await f.admin.query("select * from crm_tasks where campaign_id=$1 order by is_milestone", [campaign]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: task, project_id: board, milestone_id: milestone, body: "History", version: 4,
      status: "in_progress", board_position: 7, assignee_user_id: "actor", due_at: new Date("2027-01-05T23:59:00Z") }); // the day's last minute (0346); this ministry is on UTC
    expect(rows[1]).toMatchObject({ id: milestone, is_milestone: true, status: "done", completed_by: "actor" });
    expect((await f.admin.query("select id from campaign_tasks")).rows).toEqual([{ id: task }]);
    // Names are "<campaign> · <label>" from the app's labels, never the raw department key or an ID.
    const projects = (await f.admin.query("select department, name from task_projects where campaign_id=$1 order by department", [campaign])).rows;
    expect(projects).toEqual([
      { department: "general", name: "Example · Whole campaign" },
      { department: "prayer_intercession", name: "Example · Prayer & Intercession" },
      { department: "volunteers", name: "Example · Volunteers" },
    ]);
  } finally { await f.close(); }
}, 120000);

it("moves a ministry over the Free task limit without refusing a moved row, and counts moved tasks but not milestones", async () => {
  const tenant = randomUUID(), campaign = randomUUID(), board = randomUUID();
  const f = await testDatabase({ migrationOwner: true, beforeSharedTasksMigration: async db => {
    await db.query("insert into users(id,name,email) values ('actor','Actor','actor@example.invalid')");
    await db.query("insert into workspaces(tenant_id,name,created_by) values ($1,'Synthetic','actor')", [tenant]);
    await db.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,'actor','owner')", [tenant]);
    await db.query(`insert into campaigns(tenant_id,id,owner_user_id,type,name,idempotency_key,fingerprint)
      values ($1,$2,'actor','conference',$3,'seed',repeat('b',64))`, [tenant,campaign,"N".repeat(150)]);
    await db.query("insert into campaign_boards(tenant_id,campaign_id,id,department,created_by) values ($1,$2,$3,'general','actor')", [tenant,campaign,board]);
    await db.query("insert into campaign_milestones(tenant_id,campaign_id,board_id,id,title,created_by) values ($1,$2,$3,gen_random_uuid(),'Launch','actor')", [tenant,campaign,board]);
    // A 150-character campaign name still yields a project name within the 80-character limit, with the label whole.
    await db.query(`insert into campaign_tasks(tenant_id,campaign_id,board_id,id,title,created_by,status,position,version)
      select $1,$2,$3,gen_random_uuid(),'Moved '||g,'actor','todo',g,1 from generate_series(1,55) g`, [tenant,campaign,board]);
  } });
  try {
    // The migration itself never refuses: all 55 moved tasks arrive, and the milestone is not one of them.
    expect((await f.admin.query("select count(*)::int as n from crm_tasks where tenant_id=$1 and campaign_id=$2 and not is_milestone", [tenant, campaign])).rows[0]).toEqual({ n: 55 });
    vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
    try {
      expect(await withTenant(f.db, "actor", tenant, "workspace:read", tx => measureMeter(tx, tenant, "tasks"))).toBe(55);
      expect((await f.admin.query("select name from task_projects where campaign_id=$1 and department='general'", [campaign])).rows)
        .toEqual([{ name: `${"N".repeat(63)} · Whole campaign` }]);
      // Over the limit, moved rows still read and edit; only a new task is refused. A new milestone is never refused.
      const view = await getCampaignBoards(f.db, "actor", tenant, campaign);
      const moved = view.boards.flatMap(entry => entry.tasks)[0];
      expect(moved).toBeDefined();
      await expect(updateCampaignTask(f.db, "actor", tenant, campaign, moved.id, { version: moved.version, status: "in_progress" })).resolves.toBeDefined();
      await expect(createCampaignMilestone(f.db, "actor", tenant, campaign, { title: "Over the limit" })).resolves.toBeDefined();
      await expect(createCampaignTask(f.db, "actor", tenant, campaign, { board: "general", title: "New" }))
        .rejects.toMatchObject({ status: 403, details: { reason: "plan_limit", meter: "tasks" } });
    } finally { vi.unstubAllEnvs(); }
  } finally { await f.close(); }
}, 120000);
