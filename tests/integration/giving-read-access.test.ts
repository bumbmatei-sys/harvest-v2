import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { changeMemberAccess } from "../../src/server/access";
import { createContact } from "../../src/server/contacts";
import { createFundraising, recordGeneralGift, recordPledge, updateFundraising, getFundraising } from "../../src/server/fundraising";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// The gift ledger, its donor links and pledges: who reads them, as every role, with the person's access asked once per query (0423).
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const tables = ["giving_ledger_entries", "giving_contact_links", "fundraising_pledges"] as const;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "giving-read", "example.invalid");
  for (const [user, tenant] of [[p.owner, p.tenant], [p.outsider, p.other]] as const) {
    const person = await createContact(f.db, user, tenant, { name: "Made-up Giver" });
    await recordGeneralGift(f.db, user, tenant, { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01", contactId: person.id }, randomUUID());
    const fund = await createFundraising(f.db, user, tenant, { title: "Fund", goalCents: "1000", currency: "USD" }, randomUUID());
    await updateFundraising(f.db, user, tenant, fund.id, { version: (await getFundraising(f.db, user, tenant, fund.id)).version, action: "open" });
    await recordPledge(f.db, user, tenant, fund.id, { amountCents: "900", contactId: person.id }, randomUUID());
  }
}, 240_000);
afterAll(async () => { await f?.close(); });

/** What the app role sees, with these session settings and no filter of its own: the ministries of the rows returned. */
async function seen(user: string, tenant: string, table: string) {
  return f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${tenant}, true)`);
    return (await tx.execute<{ tenant_id: string }>(sql`select tenant_id from ${sql.identifier(table)}`)).rows.map((row) => row.tenant_id);
  });
}

it("lets only the ministry's owner and admins read, and only their own ministry's rows", async () => {
  for (const table of tables) {
    for (const user of [p.owner, p.admin]) expect(await seen(user, p.tenant, table), `${user} ${table}`).toEqual([p.tenant]);
    for (const user of [p.member, p.viewer, p.outsider, "", "nobody"]) expect(await seen(user, p.tenant, table), `${user} ${table}`).toEqual([]);
    // Their own role in one ministry opens nothing while another is in hand, or none.
    expect(await seen(p.owner, p.other, table)).toEqual([]);
    expect(await seen(p.owner, "", table)).toEqual([]);
    expect(await seen(p.outsider, p.other, table)).toEqual([p.other]);
  }
});

it("gives a collaborator or guest with every Giving grant no gift rows", async () => {
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: p.viewer, role: "collaborator", grants: { giving: "manage", crm: "manage" } });
  for (const table of tables) expect(await seen(p.viewer, p.tenant, table), table).toEqual([]);
});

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
