import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";

// U01-01 guard. Under FORCE row security, SELECT ... FOR UPDATE / FOR SHARE also applies the table's UPDATE policies. A function whose owner has
// no UPDATE policy on the table locks nothing and reads no row, and a superuser owner hides it (0269 fixed campaign invitations for this).
// This fails when a function locks rows of a table that has no UPDATE (or ALL) policy its owner can use. It cannot see a policy that covers only
// some of the rows the function reads (the account_delete fault); a function that locks another person's row needs its own concurrency test.
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { f = await testDatabase({ migrationOwner: true }); }, 120_000);
afterAll(async () => { await f?.close(); });

const locking = /\bfor\s+(?:no\s+key\s+update|key\s+share|update|share)\b/i;

/** Tables of one statement that its locking clause applies to: those named after OF, otherwise every table it reads from. */
function lockedTables(statement: string) {
  const sources = new Map<string, string>();
  for (const [, table, alias] of statement.matchAll(/\b(?:from|join)\s+public\.([a-z_0-9]+)(?:\s+(?:as\s+)?(?!where\b|for\b|join\b|on\b|order\b|left\b|inner\b|limit\b)([a-z_0-9]+))?/gi)) {
    sources.set((alias ?? table).toLowerCase(), table);
  }
  const of = /\bfor\s+(?:no\s+key\s+update|key\s+share|update|share)\s+of\s+([a-z_0-9]+(?:\s*,\s*[a-z_0-9]+)*)/i.exec(statement);
  return [...new Set(of ? of[1].split(",").map((name) => sources.get(name.trim().toLowerCase()) ?? name.trim()) : sources.values())];
}

it("every table a function locks has an UPDATE policy the function owner can use", async () => {
  const { rows: functions } = await f.admin.query<{ name: string; owner: string; body: string }>(`
    select p.proname name, pg_get_userbyid(p.proowner) owner, p.prosrc body from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`);
  const { rows: covered } = await f.admin.query<{ table: string; roles: string }>(`
    select tablename "table", roles::text roles from pg_policies where schemaname = 'public' and cmd in ('UPDATE', 'ALL') and permissive = 'PERMISSIVE'`);
  const { rows: secured } = await f.admin.query<{ table: string }>(`
    select c.relname "table" from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relrowsecurity`);
  const rls = new Set(secured.map((row) => row.table));
  const missing: string[] = [];
  let checked = 0;
  for (const fn of functions) {
    for (const statement of fn.body.replace(/--[^\n]*/g, "").split(";").filter((part) => locking.test(part))) {
      for (const table of lockedTables(statement)) {
        if (!rls.has(table)) continue;
        checked++;
        // Invoker functions run inside a definer, so they are held to the migration owner too.
        const roles = [fn.owner, f.migrationOwner, "public"];
        if (!covered.some((policy) => policy.table === table && roles.some((role) => policy.roles.replace(/[{}"]/g, "").split(",").includes(role!)))) {
          missing.push(`${fn.name} locks ${table}`);
        }
      }
    }
  }
  expect(checked).toBeGreaterThan(200);
  expect([...new Set(missing)].sort()).toEqual([]);
});
