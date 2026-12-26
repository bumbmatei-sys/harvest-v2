import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";

// U01-01: the walk of tenant-isolation-catalog.test.ts, between two PEOPLE, for the tables that carry no ministry id. The tables come from the database
// catalogue: each one is walked here or listed below with its reason, so a new one fails until somebody has looked at it.
// As there: every "nothing came back" is paired with the same statement by the person whose row it is. PROVEN means the owner reaches the row and the
// other person does not; REFUSED means the app role has no grant. Rows are synthetic, written with keys and triggers off and check constraints dropped.

const actions = ["select", "update", "delete"] as const;
type Action = typeof actions[number];
type Side = "a" | "b";
const person = { a: "isolation-person-a", b: "isolation-person-b" };
const thing = { a: randomUUID(), b: randomUUID() };

/** Without row security for the app role, on purpose: the sign-in library works on them before anyone is signed in. What protects them is in docs/acceptance/u01.md. */
const signIn: Record<string, string> = {
  users: "Sign-in looks people up before there is a session.", accounts: "The sign-in library's provider links.", sessions: "The sign-in library's sessions, found by their secret token.",
  verifications: "One-time codes, found before there is a session.", rate_limits: "Request counters keyed by address or action.", otp_cooldowns: "Wait times between codes, keyed by address.",
  roles: "The fixed list of role names; read only.",
};
/** No column says whose a row is: nothing to walk between two people. */
const nobodys: Record<string, string> = {
  bible_books: "The public Bible text.", bible_chapters: "The public Bible text.", bible_languages: "The public Bible text.", bible_verses: "The public Bible text.", bible_versions: "The public Bible text.",
  help_issues: "Harvest's published known issues, written by staff; the app reads published ones only.", help_news: "Harvest's published news, written by staff; the app reads published rows only.",
  help_pictures: "Reached through the sender's own report (policy help_own; help.test.ts proves another person reaches none).",
  worker_job_leases: "Job names and times; the app has no grant.", worker_job_receipts: "Job receipts; the app has no grant.",
};
/** Table and action pairs whose control cannot reach the row. Every entry needs its reason. */
const closed: Record<string, string> = { "account_erase_grants select": "Readable only inside the erasure transaction that wrote the row, by its token; outside it neither person sees it." };
/** Values a policy asks for, so that the row is one its own person can reach. */
const given: Record<string, Record<string, string>> = {};

type Column = { name: string; type: string; kind: string; required: boolean; person: boolean; writable: boolean; generated: boolean };
type Table = { name: string; grants: Record<Action, boolean>; rls: boolean; columns: Column[] };
let f: Awaited<ReturnType<typeof testDatabase>>, tables: Table[] = [];
const unseeded: string[] = [];
let serial = 0;
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const granted = (table: Table) => actions.some((action) => table.grants[action]);
const walked = (table: Table) => !(table.name in signIn) && table.columns.some((column) => column.person) && granted(table);

function literal(column: Column, side: Side) {
  const type = column.type;
  if (type.endsWith("[]")) return `'{}'::${type}`;
  if (column.kind === "e") return `(enum_range(null::${type}))[1]`;
  if (type === "uuid") return `'${thing[side]}'`;
  if (/^(text|character varying|character|citext|name)/.test(type)) return "gen_random_uuid()::text";
  if (/^(smallint|integer|bigint|numeric|real|double precision)/.test(type)) return String(++serial);
  if (type === "boolean") return "false";
  if (/^(timestamp|date)/.test(type)) return /expires|_until$|due/.test(column.name) ? "now() + interval '1 day'" : "now()";
  if (/^time/.test(type)) return "'10:00'";
  if (/^json/.test(type)) return "'{}'";
  if (type === "bytea") return "'\\x00'";
  return "null";
}

beforeAll(async () => {
  f = await testDatabase();
  const { rows } = await f.admin.query<Column & { table: string; rls: boolean; can_select: boolean; can_delete: boolean }>(`
    select c.relname as "table", c.relrowsecurity as rls, has_any_column_privilege('harvest_app', c.oid, 'SELECT') as can_select, has_table_privilege('harvest_app', c.oid, 'DELETE') as can_delete,
      a.attname as name, format_type(a.atttypid, null) as type, t.typtype as kind,
      a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = '' as required,
      format_type(a.atttypid, null) = 'text' and (a.attname ~ '(^(user_id|account_id|owner_id|reporter_id)|_user_id)$'
        or exists (select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = c.oid and k.confrelid = 'public.users'::regclass and a.attnum = any (k.conkey))) as person,
      a.attgenerated = '' and a.attidentity <> 'a' and has_column_privilege('harvest_app', c.oid, a.attnum, 'UPDATE') as writable,
      a.attgenerated <> '' as generated
    from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    join pg_type t on t.oid = a.atttypid
    where c.relkind in ('r', 'p', 'v', 'm') and not c.relispartition
      and not exists (select 1 from pg_attribute x where x.attrelid = c.oid and x.attname = 'tenant_id' and not x.attisdropped) order by c.relname, a.attnum`);
  const all = new Map<string, Table>();
  for (const { table, rls, can_select, can_delete, ...column } of rows) {
    if (!all.has(table)) all.set(table, { name: table, rls, grants: { select: can_select, update: false, delete: can_delete }, columns: [] });
    all.get(table)!.columns.push(column);
    if (column.writable) all.get(table)!.grants.update = true;
  }
  tables = [...all.values()];

  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    const checks = await client.query<{ t: string; c: string }>(`select conrelid::regclass::text as t, conname as c from pg_constraint
      where contype = 'c' and connamespace = 'public'::regnamespace and conrelid <> 0 and coninhcount = 0`);
    for (const check of checks.rows) await client.query(`alter table ${check.t} drop constraint ${quoted(check.c)}`);
    for (const side of ["a", "b"] as const) await client.query("insert into users (id, name, email) values ($1, $1, $1 || '@example.invalid')", [person[side]]);
    for (const table of tables.filter(walked)) for (const side of ["a", "b"] as const) {
      const columns: string[] = [], values: string[] = [];
      for (const column of table.columns) {
        if (column.generated) continue;
        const value = given[table.name]?.[column.name] ?? (column.person ? `'${person[side]}'` : undefined);
        const linked = column.type === "uuid" && /^(id|.*_id)$/.test(column.name);
        if (value === undefined && !column.required && !linked && !/expires|_until$/.test(column.name)) continue;
        columns.push(quoted(column.name));
        values.push(value ?? literal(column, side));
      }
      try { await client.query(`insert into public.${quoted(table.name)} (${columns.join(", ")}) values (${values.join(", ")})`); }
      catch (error) { unseeded.push(`${table.name}: ${(error as Error).message}`); }
    }
  } finally { await client.query("set session_replication_role = origin").catch(() => undefined); client.release(); }
}, 240_000);
afterAll(async () => { await f?.close(); });

/** How many of one person's rows `actor` reaches with `action`. "refused": the database said no. */
async function reach(table: Table, action: Action, actor: Side, rowsOf: Side): Promise<number | "refused" | { failed: string }> {
  const name = `public.${quoted(table.name)}`;
  const where = table.columns.filter((c) => c.person).map((c) => `${quoted(c.name)} = '${person[rowsOf]}'`).join(" or ");
  const set = table.columns.find((c) => c.writable && !c.person) ?? table.columns.find((c) => c.writable) ?? table.columns.find((c) => !c.generated)!;
  const statement = action === "select" ? `select count(*)::int n from ${name} where ${where}`
    : action === "delete" ? `delete from ${name} where ${where}` : `update ${name} set ${quoted(set!.name)} = ${quoted(set!.name)} where ${where}`;
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    await client.query("set local role harvest_app");
    await client.query("select set_config('app.user_id', $1, true)", [person[actor]]);
    const result = await client.query(statement);
    return action === "select" ? result.rows[0].n as number : result.rowCount ?? 0;
  } catch (error) {
    return (error as { code?: string }).code === "42501" ? "refused" : { failed: (error as Error).message };
  } finally { await client.query("rollback").catch(() => undefined); client.release(); }
}

describe("tables without a ministry id, between two people", () => {
  it("walks every one, or says why not", () => {
    const unlooked = tables.filter((t) => !walked(t) && !(t.name in signIn) && !(t.name in nobodys) && granted(t)).map((t) => t.name);
    // Anything left has a grant and no column saying whose it is, so it needs a line above.
    expect(unlooked).toEqual([]);
    for (const name of [...Object.keys(signIn), ...Object.keys(nobodys)]) expect(tables.some((t) => t.name === name), name).toBe(true);
    expect(unseeded).toEqual([]);
  });
  it("has row security on every table the app can reach, except the sign-in tables", () => {
    expect(tables.filter((t) => granted(t) && !t.rls && !(t.name in signIn) && !(t.name in nobodys)).map((t) => t.name)).toEqual([]);
  });
  it("gives a person their own rows and nobody else's", async () => {
    const leaks: string[] = [], unproven: string[] = [];
    let proven = 0, refused = 0;
    for (const table of tables.filter(walked)) for (const action of actions) for (const [actor, other] of [["a", "b"], ["b", "a"]] as const) {
      if (!table.grants[action]) { expect(await reach(table, action, actor, actor), `${table.name} ${action}`).toBe("refused"); refused += 1; continue; }
      const own = await reach(table, action, actor, actor), theirs = await reach(table, action, actor, other);
      if (typeof theirs === "number" ? theirs > 0 : theirs !== "refused") leaks.push(`${table.name} ${action}: ${JSON.stringify(theirs)}`);
      if (typeof own === "number" && own > 0) proven += 1; else if (!(`${table.name} ${action}` in closed)) unproven.push(`${table.name} ${action}: ${JSON.stringify(own)}`);
    }
    console.info(`two-person walk: ${tables.filter(walked).length} of ${tables.length} tables walked; ${proven / 2} table-and-action pairs proven both ways, ${refused / 2} refused by grant`);
    expect(leaks).toEqual([]);
    expect(unproven).toEqual([]);
  });
});
