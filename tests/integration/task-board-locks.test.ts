import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createCampaignTask, updateCampaignTask } from "../../src/server/campaign-boards";
import { getTask, moveTask } from "../../src/server/crm-tasks";

// Two people dragging on one board must both succeed: every writer of board positions takes the board's lock before any task row. Synthetic data only.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, campaign: string;
// The fixture's pool holds one connection; parallel drags need one each.
let pool: Pool, db: typeof fixture.db;
const ids: string[] = [];
// One transaction per person at a time (the membership row is locked), so each drag is a different person.
const people = ["owner-locks", ...Array.from({ length: 7 }, (_, index) => `admin-locks-${index}`)];
beforeAll(async () => {
  fixture = await testDatabase();
  pool = new Pool({ connectionString: fixture.appURL, max: people.length });
  pool.on("error", () => {});
  db = drizzle(pool, { schema });
  await fixture.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.test` })));
  tenant = (await createWorkspace(fixture.db, "owner-locks", "Board locks")).tenantId;
  for (const id of people.slice(1)) await putMember(fixture.db, "owner-locks", tenant, `${id}@example.test`, "admin");
  campaign = (await createCampaign(fixture.db, "owner-locks", tenant, { name: "Synthetic outreach", type: "local_outreach" }, "locks")).id;
  for (let index = 0; index < 8; index += 1) await createCampaignTask(fixture.db, "owner-locks", tenant, campaign, { board: "general", title: `Task ${index}` });
  ids.push(...(await fixture.admin.query("select id from crm_tasks where campaign_id=$1 order by board_position", [campaign])).rows.map((row) => row.id as string));
}, 120_000);
afterAll(async () => { await pool?.end(); await fixture?.close(); });

const version = async (id: string) => (await getTask(fixture.db, "owner-locks", tenant, id)).version;
const positions = async () => (await fixture.admin.query("select status, board_position from crm_tasks where campaign_id=$1 order by status, board_position", [campaign])).rows;

describe("parallel drags on one board", () => {
  it("never deadlock, through the task board or the project board", async () => {
    for (let round = 0; round < 10; round += 1) {
      const status = round % 2 ? "open" as const : "in_progress" as const;
      const drags = await Promise.all(ids.map(async (id, index) => ({ id, index, version: await version(id) })));
      const results = await Promise.allSettled(drags.map((drag) => drag.index % 2
        ? moveTask(db, people[drag.index], tenant, drag.id, { version: drag.version, status, index: 0 })
        : updateCampaignTask(db, people[drag.index], tenant, campaign, drag.id, { version: drag.version, status: status === "open" ? "todo" : status, position: 0 })));
      expect(results.filter((result) => result.status === "rejected").map((result) => String((result as PromiseRejectedResult).reason?.cause ?? (result as PromiseRejectedResult).reason)), `round ${round}`).toEqual([]);
    }
    // One column, numbered without gaps or doubles.
    expect((await positions()).map((row) => Number(row.board_position))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
});
