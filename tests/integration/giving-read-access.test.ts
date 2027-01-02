import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { changeMemberAccess } from "../../src/server/access";
import { createContact } from "../../src/server/contacts";
import { createFundraising, getFundraising, recordGeneralGift, recordGift, recordPledge, updateFundraising } from "../../src/server/fundraising";
import { users } from "../../src/db/schema";
import { putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// The gift ledger, its donor links and pledges: 0437 asks the person's access once per query instead of once per row. Every role must read exactly
// the rows it read before: the old row-by-row rules are put back on the same data and the two readings compared.
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const tables = ["giving_ledger_entries", "giving_contact_links", "fundraising_pledges"] as const;
const policies = { giving_ledger_entries: "giving_ledger_read", giving_contact_links: "giving_contact_links_staff", fundraising_pledges: "fundraising_pledges_staff" } as const;
/** Every kind of person, by name: what they are in the first ministry. */
let people: Record<string, string>;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "giving-read", "example.invalid");
  const extra = ["treasurer", "collaborator", "helper", "guest"].map((name) => `giving-read-${name}`);
  await f.db.insert(users).values(extra.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  for (const id of extra) await putMember(f.db, p.owner, p.tenant, `${id}@example.invalid`, "member");
  const [treasurer, collaborator, helper, guest] = extra;
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: collaborator, role: "collaborator", grants: { giving: "manage", crm: "manage" } });
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: helper, role: "collaborator", grants: {} });
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: guest, role: "guest", grants: {} });
  // The app gives area rights to collaborators only. A member with a rights row left over must still read nothing, before and after.
  await f.admin.query("select set_config('app.tenant_id', $1, false), set_config('app.access_tenant', $1, false)", [p.tenant]);
  const planted = await f.admin.query("insert into public.workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1, $2, 'giving', 'manage', $3)", [p.tenant, treasurer, p.owner]);
  expect(planted.rowCount).toBe(1);
  await f.admin.query("select set_config('app.tenant_id', '', false), set_config('app.access_tenant', '', false)");
  people = { owner: p.owner, admin: p.admin, member: p.member, "member with giving rights": treasurer, viewer: p.viewer, "collaborator with giving rights": collaborator,
    "collaborator without": helper, guest, "another ministry's owner": p.outsider, "signed out": "", "unknown person": "nobody" };
  for (const [user, tenant] of [[p.owner, p.tenant], [p.outsider, p.other]] as const) {
    const person = await createContact(f.db, user, tenant, { name: "Made-up Giver" });
    const gift = { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01", contactId: person.id };
    await recordGeneralGift(f.db, user, tenant, gift, randomUUID());
    await recordGeneralGift(f.db, user, tenant, { ...gift, contactId: null }, randomUUID());
    const fund = await createFundraising(f.db, user, tenant, { title: "Fund", goalCents: "1000", currency: "USD" }, randomUUID());
    await updateFundraising(f.db, user, tenant, fund.id, { version: (await getFundraising(f.db, user, tenant, fund.id)).version, action: "open" });
    const pledge = await recordPledge(f.db, user, tenant, fund.id, { amountCents: "900", contactId: person.id }, randomUUID());
    await recordGift(f.db, user, tenant, fund.id, { amountCents: "300", giftDate: "2026-03-02", pledgeId: pledge.id, confirmed: true }, randomUUID());
  }
}, 240_000);
afterAll(async () => { await f?.close(); });

const key = (table: string) => table === "giving_contact_links" ? "entry_id" : "id";
/** The rows the app role reads with these session settings and no filter of its own. */
async function appReads(user: string, tenant: string, table: string) {
  return f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${tenant}, true)`);
    return (await tx.execute<{ row: string }>(sql`select tenant_id || ':' || ${sql.identifier(key(table))} as row from ${sql.identifier(table)} order by 1`)).rows.map((r) => r.row);
  });
}
/** The same for the restricted owner the migrations run as (not a superuser; row security forced on it too). */
async function ownerReads(user: string, tenant: string, table: string) {
  await f.admin.query("select set_config('app.user_id', $1, false), set_config('app.tenant_id', $2, false)", [user, tenant]);
  const { rows } = await f.admin.query<{ row: string }>(`select tenant_id || ':' || ${key(table)} as row from public.${table} order by 1`);
  await f.admin.query("select set_config('app.user_id', '', false), set_config('app.tenant_id', '', false)");
  return rows.map((r) => r.row);
}
/** Everyone's reading of the three tables, with the first ministry in hand, the second, or none. */
async function everything() {
  const read: Record<string, string[]> = {};
  for (const table of tables) for (const [name, user] of Object.entries(people)) for (const [at, tenant] of [["first", p.tenant], ["second", p.other], ["none", ""]] as const) {
    read[`app | ${table} | ${name} | ${at}`] = await appReads(user, tenant, table);
    read[`owner | ${table} | ${name} | ${at}`] = await ownerReads(user, tenant, table);
  }
  return read;
}

// First: the comparison below writes the new rules itself when it puts them back.
it("asks the person's access once per query, not once per row", async () => {
  for (const table of tables) {
    const plan = await f.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${p.owner}, true), set_config('app.tenant_id', ${p.tenant}, true)`);
      return (await tx.execute<{ "QUERY PLAN": string }>(sql`explain select * from ${sql.identifier(table)}`)).rows.map((row) => row["QUERY PLAN"]).join("\n");
    });
    expect(plan, table).toContain("InitPlan");
    expect(plan, table).not.toMatch(/(Filter|Cond):.*giving_can/);
  }
});

it("gives every role exactly the rows the row-by-row rules gave", async () => {
  const now = await everything();
  for (const table of tables) await f.admin.query(`alter policy ${policies[table]} on public.${table} using (public.giving_can(tenant_id, 'owner_admin'))`);
  let before: Record<string, string[]>;
  try {
    before = await everything();
  } finally {
    for (const table of tables) await f.admin.query(`alter policy ${policies[table]} on public.${table} using (
      tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid)
      and (select public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin')))`);
  }
  expect(now).toEqual(before);
  // And the comparison is of something: only owners and admins of the ministry in hand read its rows, never another's.
  for (const table of tables) {
    const rows = table === "giving_ledger_entries" ? 3 : table === "giving_contact_links" ? 1 : 1;
    for (const name of ["owner", "admin"]) {
      expect(now[`app | ${table} | ${name} | first`].length, `${name} ${table}`).toBeGreaterThanOrEqual(rows);
      expect(now[`app | ${table} | ${name} | first`].every((row) => row.startsWith(p.tenant))).toBe(true);
    }
    const readers = Object.entries(now).filter(([label, found]) => label.startsWith(`app | ${table} |`) && found.length).map(([label]) => label.split(" | ").slice(2).join(" in the "));
    expect(readers.sort(), table).toEqual(["admin in the first", "another ministry's owner in the second", "owner in the first"]);
  }
});
