import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { testDatabase } from "../database";
import { callAs } from "../helpers/definer-call";
import { readStoreAnalytics } from "../../src/server/store-analytics";

it("returns suppressed enrolments and joins, by the ministry's days, to ministry owners and admins", async () => {
  const fixture = await testDatabase({ migrationOwner: true });
  const tenant = randomUUID(), course = randomUUID(), community = randomUUID();
  try {
    await fixture.admin.query(`insert into users (id, name, email)
      select 'synthetic-' || n, 'Synthetic fixture', 'synthetic-' || n || '@example.invalid' from generate_series(1, 7) n`);
    await fixture.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic store', 'synthetic-1')", [tenant]);
    await fixture.admin.query(`insert into workspace_members (tenant_id,user_id,role_id)
      values ($1,'synthetic-1','owner'), ($1,'synthetic-2','admin'), ($1,'synthetic-3','member')`, [tenant]);
    await fixture.admin.query(`insert into catalog_items (tenant_id,id,slug,title,kind)
      values ($1,$2,'synthetic-course','Course','course')`, [tenant, course]);
    await fixture.admin.query(`insert into catalog_enrolments (tenant_id,item_id,user_id)
      select $1,$2,'synthetic-' || n from generate_series(1,5) n`, [tenant, course]);
    await fixture.admin.query(`insert into communities (tenant_id,id,slug,name)
      values ($1,$2,'synthetic-community','Community')`, [tenant, community]);
    await fixture.admin.query(`insert into community_memberships (tenant_id,community_id,user_id,joined_at)
      values ($1,$2,'synthetic-6',now() - interval '1 day')`, [tenant, community]);
    const report = await readStoreAnalytics(fixture.db, "synthetic-1", tenant);
    expect(report.days).toHaveLength(30);
    expect(report.days.slice(-3).map((day) => day.count)).toEqual([0, null, 5]);
    expect(report.items).toEqual([
      { id: community, title: "Community", kind: "community", count: null },
      { id: course, title: "Course", kind: "course", count: 5 },
    ]);
    await expect(readStoreAnalytics(fixture.db, "synthetic-2", tenant)).resolves.toEqual(report);
    await expect(readStoreAnalytics(fixture.db, "synthetic-3", tenant)).rejects.toMatchObject({ status: 403 });
    await expect(readStoreAnalytics(fixture.db, "synthetic-7", tenant)).rejects.toMatchObject({ status: 403 });

    // The function itself, not only the server check in front of it: another ministry's owner gets nothing, whichever ministry is current.
    const other = randomUUID();
    await fixture.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Another synthetic store', 'synthetic-7')", [other]);
    await fixture.admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,'synthetic-7','owner')", [other]);
    const ask = async (user: string, ministry: string) => (await callAs<{ report: unknown }>(fixture.db, { user, ministry }, sql`select public.store_analytics(${tenant}::uuid) as report`))[0].report;
    expect(await ask("synthetic-1", tenant)).not.toBeNull();
    for (const [user, ministry] of [["synthetic-7", tenant], ["synthetic-7", other], ["synthetic-1", other], ["synthetic-3", tenant]]) expect(await ask(user, ministry)).toBeNull();

    // Auckland is half a day ahead: at 12:30 UTC it is already the next day there, and the last thirty days end on the ministry's today.
    await fixture.admin.query("update workspaces set time_zone = 'Pacific/Auckland' where tenant_id = $1", [tenant]);
    await fixture.admin.query("update catalog_enrolments set enrolled_at = ((now() at time zone 'Pacific/Auckland')::date::timestamp + interval '30 minutes') at time zone 'Pacific/Auckland' where tenant_id = $1", [tenant]);
    const local = await readStoreAnalytics(fixture.db, "synthetic-1", tenant);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
    expect({ zone: local.timeZone, through: local.through, last: local.days.at(-1) }).toEqual({ zone: "Pacific/Auckland", through: today, last: { day: today, count: 5 } });
  } finally { await fixture.close(); }
});
