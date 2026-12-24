import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { testDatabase } from "../database";
import { isOverdue } from "../../src/lib/crm-tasks";
import { zonedIsoDate } from "../../src/lib/time-zone";

// West of UTC, on it, east of it, and a name the database does not know.
const zones = ["America/Chicago", "UTC", "Pacific/Auckland", "Not/AZone"];

it("gives moved campaign days back their day, leaving edited rows and unknown zones alone", async () => {
  const ministries = zones.map((zone) => ({ zone, tenant: randomUUID(), campaign: randomUUID(), board: randomUUID(), task: randomUUID(), milestone: randomUUID(), edited: randomUUID() }));
  const chosen = new Date("2027-02-01T17:30:00Z");
  const f = await testDatabase({ migrationOwner: true,
    beforeSharedTasksMigration: async (db) => {
      await db.query("insert into users(id,name,email) values ('actor','Actor','actor@example.invalid')");
      for (const m of ministries) {
        await db.query("insert into workspaces(tenant_id,name,created_by,time_zone) values ($1,'Synthetic','actor',$2)", [m.tenant, m.zone]);
        await db.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,'actor','owner')", [m.tenant]);
        await db.query(`insert into campaigns(tenant_id,id,owner_user_id,type,name,idempotency_key,fingerprint)
          values ($1,$2,'actor','conference','Example',$3,repeat('a',64))`, [m.tenant, m.campaign, m.tenant]);
        await db.query("insert into campaign_boards(tenant_id,campaign_id,id,department,created_by) values ($1,$2,$3,'general','actor')", [m.tenant, m.campaign, m.board]);
        await db.query("insert into campaign_milestones(tenant_id,campaign_id,board_id,id,title,created_by,due_date) values ($1,$2,$3,$4,'Launch','actor','2027-01-05')", [m.tenant, m.campaign, m.board, m.milestone]);
        for (const id of [m.task, m.edited]) await db.query("insert into campaign_tasks(tenant_id,campaign_id,board_id,id,title,created_by,due_date) values ($1,$2,$3,$4,'Example','actor','2027-01-05')", [m.tenant, m.campaign, m.board, id]);
      }
    },
    beforeDueDateMigration: async (db) => {
      // Someone has set a time of their own since the move.
      for (const m of ministries) await db.query("update crm_tasks set due_at=$2 where id=$1", [m.edited, chosen]);
    } });
  try {
    const due = async (id: string) => (await f.admin.query<{ due_at: Date }>("select due_at from crm_tasks where id=$1", [id])).rows[0]!.due_at;
    for (const m of ministries) {
      expect(await due(m.edited), m.zone).toEqual(chosen);
      for (const id of [m.task, m.milestone]) {
        const at = await due(id);
        if (m.zone === "Not/AZone") { expect(at).toEqual(new Date("2027-01-05T00:00:00Z")); continue; }
        expect(zonedIsoDate(at, m.zone), m.zone).toBe("2027-01-05");
        // Not overdue while that day is still going there: two minutes before it ends.
        expect(isOverdue("open", at, new Date(at.getTime() - 60_000)), m.zone).toBe(false);
        expect(zonedIsoDate(new Date(at.getTime() + 60_000), m.zone), m.zone).toBe("2027-01-06");
      }
    }
    const before = (await f.admin.query("select id,due_at from crm_tasks order by id")).rows;
    for (const statement of (await readFile("drizzle/0346_campaign_due_dates.sql", "utf8")).split("--> statement-breakpoint")) await f.admin.query(statement);
    expect((await f.admin.query("select id,due_at from crm_tasks order by id")).rows).toEqual(before);
  } finally { await f.close(); }
}, 120000);
