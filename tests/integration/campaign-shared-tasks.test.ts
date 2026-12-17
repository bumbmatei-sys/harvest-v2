import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { testDatabase } from "../database";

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
  } });
  try {
    const { rows } = await f.admin.query("select * from crm_tasks where campaign_id=$1 order by is_milestone", [campaign]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: task, project_id: board, milestone_id: milestone, body: "History", version: 4,
      status: "in_progress", board_position: 7, assignee_user_id: "actor", due_at: new Date("2027-01-05T00:00:00Z") });
    expect(rows[1]).toMatchObject({ id: milestone, is_milestone: true, status: "done", completed_by: "actor" });
    expect((await f.admin.query("select id from campaign_tasks")).rows).toEqual([{ id: task }]);
  } finally { await f.close(); }
}, 120000);
