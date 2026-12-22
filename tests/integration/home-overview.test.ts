import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { communities, crmTasks, users } from "../../src/db/schema";
import { changeMemberAccess } from "../../src/server/access";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// Harvest Mobile M3: the phone Home overview aggregate against a real database with RLS. Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const owner = "home-owner", viewer = "home-viewer", crmGuest = "home-crm-view", other = "home-other";
const now = new Date();
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values([owner, viewer, crmGuest, other].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Home ministry")).tenantId;
  otherTenant = (await createWorkspace(f.db, other, "Other home ministry")).tenantId;
  await putMember(f.db, owner, tenant, `${viewer}@example.invalid`, "viewer");
  await putMember(f.db, owner, tenant, `${crmGuest}@example.invalid`, "member");
  await changeMemberAccess(f.db, owner, tenant, { userId: crmGuest, role: "collaborator", grants: { crm: "view", tasks: "view" } });
  await f.admin.query(`insert into contacts(tenant_id,name) select $1::uuid,'Synthetic person' from generate_series(1,4)`, [tenant]);
  await f.admin.query(`insert into contacts(tenant_id,name,erased_at) values ($1::uuid,'Erased person',now())`, [tenant]);
  await f.admin.query(`insert into contacts(tenant_id,name) select $1::uuid,'Other ministry person' from generate_series(1,7)`, [otherTenant]);
  const soon = new Date(now.getTime() - 10 * 60_000), later = new Date(now.getTime() + 3 * 86_400_000), late = new Date(now.getTime() - 2 * 86_400_000);
  await withTenant(f.db, owner, tenant, "tasks:write", (tx) => tx.insert(crmTasks).values([
    { tenantId: tenant, title: "Due a moment ago", assigneeUserId: owner, createdBy: owner, dueAt: soon },
    { tenantId: tenant, title: "Overdue task", assigneeUserId: owner, createdBy: owner, dueAt: late },
    { tenantId: tenant, title: "Later task", assigneeUserId: owner, createdBy: owner, dueAt: later },
    { tenantId: tenant, title: "Viewer's own task", assigneeUserId: viewer, createdBy: owner, dueAt: soon },
  ]));
  await withTenant(f.db, owner, tenant, "communities:manage", (tx) => tx.insert(communities).values([
    // Distinct creation times, so the oldest-first order is fixed (rows from one statement would share now()).
    { tenantId: tenant, slug: "home-harvest", name: "Harvest", createdBy: owner, createdAt: new Date(now.getTime() - 3 * 60_000) },
    { tenantId: tenant, slug: "home-prayer", name: "Prayer Room", createdBy: owner, createdAt: new Date(now.getTime() - 2 * 60_000) },
    { tenantId: tenant, slug: "home-archived", name: "Archived group", createdBy: owner, status: "archived", createdAt: new Date(now.getTime() - 60_000) },
  ]));
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    // The ledger's fundraising and pledge links are not under test here.
    await client.query("set local session_replication_role = replica");
    const gift = randomUUID();
    await client.query(`insert into giving_ledger_entries(tenant_id,id,fundraising_id,amount_cents,currency,kind,gift_date,confirmed_by,idempotency_key,fingerprint) values
      ($1,$2,$3,20000,'EUR','gift',current_date,$4,'k1','f1'),($1,gen_random_uuid(),$3,30000,'EUR','gift',current_date,$4,'k2','f2'),
      ($1,gen_random_uuid(),$3,5000,'EUR','gift',current_date,$4,'k3','f3')`, [tenant, gift, randomUUID(), owner]);
    await client.query(`insert into giving_ledger_entries(tenant_id,fundraising_id,amount_cents,currency,kind,correction_of,reason,gift_date,confirmed_by,idempotency_key,fingerprint)
      values ($1,$2,-5000,'EUR','reversal',(select id from giving_ledger_entries where tenant_id=$1 and idempotency_key='k3'),'entered_in_error',current_date,$3,'k4','f4')`, [tenant, randomUUID(), owner]);
  } finally {
    await client.query("commit");
    client.release();
  }
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("refuses a member of another ministry", async () => {
  await expect(ministryHomeOverview(f.db, other, tenant, now)).rejects.toMatchObject({ status: 403 });
});

it("gives the owner every block from this ministry only", async () => {
  const home = await ministryHomeOverview(f.db, owner, tenant, now);
  expect(home.contacts).toBe(4);
  // The archived community is left out.
  expect(home.communities?.map((row) => row.name)).toEqual(["Harvest", "Prayer Room"]);
  // 500 net of the reversal; the reversed gift no longer counts.
  expect(home.giving).toMatchObject({ currency: "EUR", totalCents: "50000", gifts: 2 });
  expect(home.giving?.trend).toHaveLength(12);
  expect(home.focus?.map((row) => [row.title, row.overdue])).toEqual([["Overdue task", true], ["Due a moment ago", true]]);
  expect(home.notifications?.items.map((row) => row.taskTitle)).toEqual(expect.arrayContaining(["Due a moment ago"]));
  expect(home.notifications?.unread).toBeGreaterThan(0);
  expect(home.notifications?.items.every((row) => row.unread)).toBe(true);
});

it("adds the later dated tasks for the phone Calendar, still only the member's own and only what they may read", async () => {
  const mine = await ministryHomeOverview(f.db, owner, tenant, now, { schedule: true });
  expect(mine.focus?.map((row) => [row.title, row.overdue])).toEqual([["Overdue task", true], ["Due a moment ago", true], ["Later task", false]]);
  const theirs = await ministryHomeOverview(f.db, viewer, tenant, now, { schedule: true });
  expect(theirs.focus?.map((row) => row.title)).toEqual(["Viewer's own task"]);
});

it("gives the phone Calendar every coming published event, not the chart's five, and no drafts", async () => {
  vi.stubEnv("HARVEST_EVENTS", "1");
  const hour = 3_600_000;
  for (let n = 1; n <= 7; n++) {
    const id = randomUUID(), starts = now.getTime() + n * 24 * hour;
    await saveEvent(f.db, owner, tenant, id, { version: 0, title: `Coming ${n}`, description: "", timeZone: "UTC", capacity: null, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(starts).toISOString(), endsAt: new Date(starts + hour).toISOString() });
    if (n < 7) await transitionEvent(f.db, owner, tenant, id, { action: "publish", version: 1 });
  }
  const mine = await ministryHomeOverview(f.db, owner, tenant, now, { schedule: true });
  expect(mine.focus?.filter((row) => row.kind === "event").map((row) => row.title)).toEqual(["Coming 1", "Coming 2", "Coming 3", "Coming 4", "Coming 5", "Coming 6"]);
});

it("shows a viewer no Contacts figure and no giving, only their own tasks", async () => {
  const home = await ministryHomeOverview(f.db, viewer, tenant, now);
  expect(home).not.toHaveProperty("contacts");
  expect(home).not.toHaveProperty("giving");
  expect(home.communities).toHaveLength(2);
  expect(home.focus?.map((row) => row.title)).toEqual(["Viewer's own task"]);
});

it("follows a collaborator's CRM view grant: contacts and tasks, no communities or giving", async () => {
  const home = await ministryHomeOverview(f.db, crmGuest, tenant, now);
  expect(home.contacts).toBe(4);
  expect(home).not.toHaveProperty("communities");
  expect(home).not.toHaveProperty("giving");
  expect(home.focus).toEqual([]);
  expect(home.notifications).toEqual({ items: [], unread: 0 });
});
