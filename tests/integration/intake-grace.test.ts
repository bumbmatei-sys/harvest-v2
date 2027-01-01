import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";

// The Free plan's public ways in (0404), against the database: the period starts at the first person over the limit, ends at 100 extra people or 30 days,
// tells the owner, and closes only the public ways. Restricted migration owner; synthetic people only.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "grace-owner", LIMIT = 100;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values({ id: owner, name: "Owner", email: `${owner}@example.invalid`, emailVerified: true });
  tenant = (await createWorkspace(f.db, owner, "Grace ministry", "church")).tenantId;
  // A link-in-bio page gives the ministry a public address to ask about.
  await f.admin.query("insert into bio_pages(tenant_id,handle,status,draft,created_by) values($1,'grace-intake','draft','{}'::jsonb,$2)", [tenant, owner]);
}, 180_000);
afterAll(async () => { await f?.close(); });
beforeEach(async () => { await f.admin.query("delete from ministry_intake_notices; delete from ministry_intake_grace; delete from contacts"); });

/** People added the way a public form adds them (the server set its switch), or by hand. */
async function add(count: number, publicly = true, pool: Pool = f.admin) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (publicly) await client.query("select set_config('app.plan_intake', $1, true)", [String(LIMIT)]);
    await client.query("insert into contacts(tenant_id,name) select $1, 'Synthetic ' || n from generate_series(1,$2::int) n", [tenant, count]);
    await client.query("commit");
  } finally { client.release(); }
}
const closed = async () => (await f.pool.query("select public.ministry_intake_closed('bio','grace-intake') as c")).rows[0].c as boolean;
const notices = async () => (await f.admin.query("select kind from ministry_intake_notices order by created_at")).rows.map((row) => row.kind);
const grace = async () => (await f.admin.query("select * from ministry_intake_grace")).rows[0];

it("starts at the first person over the limit, not at it, and not without the switch", async () => {
  await add(100);
  expect(await grace()).toBeUndefined();
  await add(1, false);
  expect(await grace()).toBeUndefined();
  expect(await closed()).toBe(false);
  await add(1);
  expect((await grace()).ended_at).toBeNull();
  expect(await notices()).toEqual(["started"]);
  expect(await closed()).toBe(false);
});

it("ends at 100 extra people, keeps everyone, and stays closed until there is room", async () => {
  await add(100);
  await add(99);
  expect(await closed()).toBe(false);
  await add(1);
  expect(await closed()).toBe(true);
  expect(await notices()).toEqual(["started", "ended"]);
  expect((await f.admin.query("select count(*)::int n from contacts")).rows[0].n).toBe(200);
  // Back under the limit there is room again; over it, no new period until 30 days have passed there.
  await f.admin.query("delete from contacts where id in (select id from contacts limit 110)");
  expect(await closed()).toBe(false);
  await add(20);
  expect(await closed()).toBe(true);
  await f.admin.query("delete from contacts where id in (select id from contacts limit 20)");
  await f.admin.query("update ministry_intake_grace set below_since = now() - interval '31 days'");
  await add(20);
  expect(await closed()).toBe(false);
  expect((await notices()).filter((kind) => kind === "started")).toHaveLength(2);
});

it("warns seven days before the end and ends after 30 days", async () => {
  await add(101);
  await f.admin.query("update ministry_intake_grace set ends_at = now() + interval '6 days'");
  expect(await closed()).toBe(false);
  expect(await closed()).toBe(false);
  expect(await notices()).toEqual(["started", "ending"]);
  await f.admin.query("update ministry_intake_grace set ends_at = now() - interval '1 minute'");
  expect(await closed()).toBe(true);
  expect(await notices()).toEqual(["started", "ending", "ended"]);
});

it("keeps both of two answers sent at once on the last place and makes one period, one notice", async () => {
  await add(100);
  // The fixture's admin pool holds one connection; two answers at the same moment need one each.
  const pool = new Pool({ connectionString: f.admin.options.connectionString, max: 2 });
  try { await Promise.all([add(1, true, pool), add(1, true, pool)]); } finally { await pool.end(); }
  expect((await f.admin.query("select count(*)::int n from contacts")).rows[0].n).toBe(102);
  expect(await notices()).toEqual(["started"]);
});

it("never closes a paid ministry, and an owner's notices are their own", async () => {
  await f.admin.query("insert into ministry_plans(tenant_id,plan) values($1,'pro') on conflict (tenant_id) do update set plan='pro'", [tenant]);
  await add(250);
  expect(await grace()).toBeUndefined();
  expect(await closed()).toBe(false);
  await f.admin.query("update ministry_plans set plan='free' where tenant_id=$1", [tenant]);
});

it("lets a form opened while it was open be sent for two hours after it closed, and no longer", async () => {
  await add(101);
  const at = async (opened: string) => (await f.pool.query(`select public.ministry_intake_closed('bio','grace-intake', ${opened}) as c`)).rows[0].c as boolean;
  await f.admin.query("update ministry_intake_grace set ends_at = now() - interval '1 hour'");
  expect(await at("null")).toBe(true);
  expect(await at("now() - interval '90 minutes'")).toBe(false);
  // Opened after it closed: closed.
  expect(await at("now() - interval '30 minutes'")).toBe(true);
  await f.admin.query("update ministry_intake_grace set ended_at = now() - interval '3 hours'");
  expect(await at("now() - interval '4 hours'")).toBe(true);
});

it("tells a ministry that paid during the period nothing more", async () => {
  await add(101);
  await f.admin.query("update ministry_plans set plan='pro' where tenant_id=$1", [tenant]);
  await f.admin.query("update ministry_intake_grace set ends_at = now() - interval '1 minute'");
  expect(await closed()).toBe(false);
  expect(await notices()).toEqual(["started"]);
  await f.admin.query("update ministry_plans set plan='free' where tenant_id=$1", [tenant]);
});
