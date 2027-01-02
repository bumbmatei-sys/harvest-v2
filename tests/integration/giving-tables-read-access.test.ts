import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { changeMemberAccess } from "../../src/server/access";
import { recordGeneralGift } from "../../src/server/fundraising";
import { users } from "../../src/db/schema";
import { putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));

// Expenses, recurring gifts, receipt numbers and statement lines: 0441 asks the person's access once per query instead of once per row. Every role must
// read, lock, delete and add exactly what it could before: the old row-by-row rules are put back on the same data and the two compared.
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
const once = "tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid) and (select public.giving_can(nullif(current_setting('app.tenant_id', true), '')::uuid, 'owner_admin'))";
const byRow = "public.giving_can(tenant_id, 'owner_admin')";
const policies = [
  { table: "ministry_expenses", policy: "ministry_expenses_finance", and: "" },
  { table: "giving_recurrences", policy: "giving_staff", and: "" },
  { table: "giving_receipt_numbers", policy: "giving_staff", and: "" },
  { table: "giving_statement_rows", policy: "giving_statement_read", and: "" },
  { table: "giving_statement_rows", policy: "giving_statement_confirm", and: " and expires_at > statement_timestamp()" },
  { table: "giving_statement_rows", policy: "giving_statement_discard", and: " and gift_id is null" },
];
const tables = [...new Set(policies.map((item) => item.table))];
const key = (table: string) => table === "giving_receipt_numbers" ? "number" : "id";
/** Every kind of person, by name: what they are in the first ministry. */
let people: Record<string, string>;

/** Runs with these session settings, as the app role, and undoes whatever it did. */
async function asApp<T>(user: string, tenant: string, work: (tx: Parameters<Parameters<typeof f.db.transaction>[0]>[0]) => Promise<T>, keep = false) {
  const undo = new Error("undo");
  let result!: T;
  await f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user}, true), set_config('app.tenant_id', ${tenant}, true)`);
    result = await work(tx);
    if (!keep) throw undo;
  }).catch((error) => { if (error !== undo) throw error; });
  return result;
}
const names = (rows: { row: string }[]) => rows.map((r) => r.row);
const select = (table: string, lock = false) => sql`select tenant_id || ':' || ${sql.identifier(key(table))} as row from ${sql.identifier(table)} order by 1 ${sql.raw(lock ? "for update" : "")}`;
/** A new row for `tenant`, written by `user`. */
const add = (table: string, tenant: string, user: string) => {
  const id = randomUUID();
  if (table === "ministry_expenses") return sql`insert into ministry_expenses (tenant_id, id, spent_on, category, amount_cents, currency, idempotency_key, fingerprint, recorded_by) values (${tenant}, ${id}, '2026-03-01', 'Other', 100, 'USD', ${id}, ${id}, ${user})`;
  if (table === "giving_recurrences") return sql`insert into giving_recurrences (tenant_id, supporter_name, amount_cents, currency, frequency, starts_on) values (${tenant}, 'Made-up Giver', 100, 'USD', 'monthly', '2026-03-01')`;
  // No such gift: where writing is allowed the gift key refuses it (23503), elsewhere the row rules do first (42501).
  if (table === "giving_receipt_numbers") return sql`insert into giving_receipt_numbers (tenant_id, number, entry_id) values (${tenant}, 900, ${id})`;
  return sql`insert into giving_statement_rows (tenant_id, gift_date, amount_cents, currency, fingerprint, expires_at) values (${tenant}, '2026-03-01', 100, 'USD', ${id.replaceAll("-", "").repeat(2)}, now() + interval '1 day')`;
};
/** "done", or the database's refusal code. */
async function tried(user: string, tenant: string, statement: ReturnType<typeof sql>) {
  try {
    await asApp(user, tenant, (tx) => tx.execute(statement));
    return "done";
  } catch (error) {
    const { code, cause } = error as { code?: string; cause?: { code?: string } };
    return code ?? cause?.code ?? "unknown";
  }
}
/** The same reading for the restricted owner the migrations run as (not a superuser; row security forced on it too). */
async function ownerReads(user: string, tenant: string, table: string) {
  await f.admin.query("select set_config('app.user_id', $1, false), set_config('app.tenant_id', $2, false)", [user, tenant]);
  const { rows } = await f.admin.query<{ row: string }>(`select tenant_id || ':' || ${key(table)} as row from public.${table} order by 1`);
  await f.admin.query("select set_config('app.user_id', '', false), set_config('app.tenant_id', '', false)");
  return names(rows);
}
/** What everyone can do with the four tables, with the first ministry in hand, the second, or none. */
async function everything() {
  const found: Record<string, unknown> = {};
  for (const table of tables) for (const [name, user] of Object.entries(people)) for (const [at, tenant] of [["first", p.tenant], ["second", p.other], ["none", ""]] as const) {
    const label = `${table} | ${name} | ${at}`;
    found[`read | ${label}`] = await asApp(user, tenant, async (tx) => names((await tx.execute<{ row: string }>(select(table))).rows));
    found[`owner read | ${label}`] = await ownerReads(user, tenant, table);
    // UPDATE picks its rows by the update rules; locking them asks exactly those without changing anything.
    if (table !== "giving_receipt_numbers") found[`lock | ${label}`] = await asApp(user, tenant, async (tx) => names((await tx.execute<{ row: string }>(select(table, true))).rows));
    if (table === "giving_statement_rows") found[`delete | ${label}`] = await asApp(user, tenant, async (tx) => names((await tx.execute<{ row: string }>(sql`delete from giving_statement_rows returning tenant_id || ':' || id as row`)).rows).sort());
    found[`add to the first | ${label}`] = await tried(user, tenant, add(table, p.tenant, user));
  }
  return found;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  p = await seedPeople(f, "giving-tables", "example.invalid");
  const extra = ["treasurer", "collaborator", "helper", "guest"].map((name) => `giving-tables-${name}`);
  await f.db.insert(users).values(extra.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  for (const id of extra) await putMember(f.db, p.owner, p.tenant, `${id}@example.invalid`, "member");
  const [treasurer, collaborator, helper, guest] = extra;
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: collaborator, role: "collaborator", grants: { giving: "manage", crm: "manage" } });
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: helper, role: "collaborator", grants: {} });
  await changeMemberAccess(f.db, p.owner, p.tenant, { userId: guest, role: "guest", grants: {} });
  // The app gives area rights to collaborators only. A member with a rights row left over must still have nothing, before and after.
  await f.admin.query("select set_config('app.tenant_id', $1, false), set_config('app.access_tenant', $1, false)", [p.tenant]);
  expect((await f.admin.query("insert into public.workspace_member_access (tenant_id, user_id, area, level, granted_by) values ($1, $2, 'giving', 'manage', $3)", [p.tenant, treasurer, p.owner])).rowCount).toBe(1);
  await f.admin.query("select set_config('app.tenant_id', '', false), set_config('app.access_tenant', '', false)");
  people = { owner: p.owner, admin: p.admin, member: p.member, "member with giving rights left over": treasurer, viewer: p.viewer, "collaborator with giving rights": collaborator,
    "collaborator without": helper, guest, "another ministry's owner": p.outsider, "signed out": "", "unknown person": "nobody" };
  for (const [user, tenant] of [[p.owner, p.tenant], [p.outsider, p.other]] as const) {
    const gift = await recordGeneralGift(f.db, user, tenant, { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01", supporterName: "Made-up Giver" }, randomUUID());
    await asApp(user, tenant, async (tx) => {
      for (const table of ["ministry_expenses", "giving_recurrences"]) await tx.execute(add(table, tenant, user));
      await tx.execute(sql`insert into giving_receipt_settings (tenant_id, last_number) values (${tenant}, 1)`);
      await tx.execute(sql`insert into giving_receipt_numbers (tenant_id, number, entry_id) values (${tenant}, 1, ${gift.id})`);
      // Three statement lines: waiting, past its time, and confirmed.
      for (const [mark, expires] of [["a", "1 day"], ["b", "-1 day"], ["c", "1 day"]] as const) {
        await tx.execute(sql`insert into giving_statement_rows (tenant_id, gift_date, amount_cents, currency, fingerprint, expires_at) values (${tenant}, '2026-03-01', 100, 'USD', ${mark.repeat(64)}, now() + ${expires}::interval)`);
      }
      await tx.execute(sql`update giving_statement_rows set gift_id = ${gift.id}, gift_date = null, amount_cents = null, currency = null, reference = null, counterparty_name = null, fingerprint = null, expires_at = null where fingerprint = ${"c".repeat(64)}`);
    }, true);
  }
}, 240_000);
afterAll(async () => { await f?.close(); });

// First: the comparison below writes the new rules itself when it puts them back.
it("asks the person's access once per query, not once per row", async () => {
  for (const table of tables) {
    const plan = await asApp(p.owner, p.tenant, async (tx) => (await tx.execute<{ "QUERY PLAN": string }>(sql`explain select * from ${sql.identifier(table)}`)).rows.map((row) => row["QUERY PLAN"]).join("\n"));
    expect(plan, table).toContain("InitPlan");
    expect(plan, table).not.toMatch(/(Filter|Cond):.*giving_can/);
  }
});

it("lets every role read, lock, delete and add exactly what the row-by-row rules did", async () => {
  const now = await everything();
  for (const { table, policy, and } of policies) await f.admin.query(`alter policy ${policy} on public.${table} using (${byRow}${and})`);
  let before: Record<string, unknown>;
  try {
    before = await everything();
  } finally {
    for (const { table, policy, and } of policies) await f.admin.query(`alter policy ${policy} on public.${table} using (${once}${and})`);
  }
  expect(now).toEqual(before);
  // And the comparison is of something: only owners and admins of the ministry in hand read its rows, never another's.
  for (const table of tables) {
    const readers = Object.entries(now).filter(([label, found]) => label.startsWith(`read | ${table} |`) && (found as string[]).length).map(([label]) => label.split(" | ").slice(2).join(" in the "));
    expect(readers.sort(), table).toEqual(["admin in the first", "another ministry's owner in the second", "owner in the first"]);
    for (const name of ["owner", "admin"]) expect((now[`read | ${table} | ${name} | first`] as string[]).every((row) => row.startsWith(p.tenant))).toBe(true);
    // The row named here is what an owner of the first ministry sees.
    expect((now[`read | ${table} | owner | first`] as string[]).length, table).toBe(table === "giving_statement_rows" ? 3 : 1);
  }
  for (const table of tables) {
    for (const name of ["member", "member with giving rights left over", "collaborator with giving rights", "another ministry's owner", "signed out"]) expect(now[`add to the first | ${table} | ${name} | first`], `${name} ${table}`).toBe("42501");
    expect(now[`add to the first | ${table} | owner | first`], table).toBe(table === "giving_receipt_numbers" ? "23503" : "done");
  }
  expect((now["lock | giving_statement_rows | owner | first"] as string[]).length, "past its time is not confirmed").toBe(1);
  expect((now["delete | giving_statement_rows | owner | first"] as string[]).length, "a confirmed line stays").toBe(2);
});
