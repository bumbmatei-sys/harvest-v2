import { afterAll, beforeAll, expect, it } from "vitest";
import { listWorkspaces } from "@/server/workspaces";
import { testDatabase } from "../database";

// The switcher lists a person's ministries oldest membership first, however the rows happen to lie in the table. Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { f = await testDatabase(); }, 240_000);
afterAll(async () => { await f?.close(); });

it("puts the oldest membership first", async () => {
  await f.admin.query("insert into users (id, name, email) values ('order-a', 'A', 'order-a@example.invalid')");
  // The newer membership is written first and has the smaller ID, so reading without an order gives it first, by table or by index.
  for (const [tenant, name, joined] of [["00000000-0000-4000-8000-000000000002", "Hope Outreach", "2026-02-01"], ["ffffffff-0000-4000-8000-000000000001", "Grace Church", "2026-01-01"]]) {
    await f.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, $2, 'order-a')", [tenant, name]);
    await f.admin.query("insert into workspace_members (tenant_id, user_id, role_id, created_at) values ($1, 'order-a', 'owner', $2)", [tenant, joined]);
  }
  expect((await listWorkspaces(f.db, "order-a")).map((ministry) => ministry.name)).toEqual(["Grace Church", "Hope Outreach"]);
});
