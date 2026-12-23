import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";

// U01-01: no ministry can read, change or delete another's rows, for every table that carries a ministry id. The list of tables comes from the
// database catalogue, so a new one is covered (or fails here) without anybody adding it. Synthetic values only: each table gets one row per
// ministry, written with foreign keys and triggers off and check constraints dropped, since only row security is under test. That also means a
// policy that opens a row for one particular value (a "published" status) is not exercised here; those are the module tests' job.

/** Tables whose rows the other ministry is MEANT to reach, or that cannot be given a row. Every entry needs its reason. */
const exceptions: Record<string, { allow: ("select" | "update" | "delete")[]; reason: string }> = {};

const actions = ["select", "update", "delete"] as const;
const ministry = { a: randomUUID(), b: randomUUID() }, owner = { a: "isolation-owner-a", b: "isolation-owner-b" };
type Column = { name: string; type: string; kind: string; required: boolean; ministry: boolean; writable: boolean };
type Table = { name: string; view: boolean; columns: Column[] };

let f: Awaited<ReturnType<typeof testDatabase>>, tables: Table[] = [];
const unseeded: string[] = [];
let serial = 0;
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

// A value for a column that has no default, by its type.
function literal(column: Column) {
  const type = column.type;
  if (type.endsWith("[]")) return `'{}'::${type}`;
  if (column.kind === "e") return `(enum_range(null::${type}))[1]`;
  if (type === "uuid") return "gen_random_uuid()";
  if (/^(text|character varying|character|citext|name)/.test(type)) return "gen_random_uuid()::text";
  if (/^(smallint|integer|bigint|numeric|real|double precision)/.test(type)) return String(++serial);
  if (type === "boolean") return "false";
  if (/^(timestamp|date)/.test(type)) return "now()";
  if (/^time/.test(type)) return "'10:00'";
  if (/^json/.test(type)) return "'{}'";
  if (type === "bytea") return "'\\x00'";
  if (type === "inet") return "'127.0.0.1'";
  if (type === "interval") return "'1 day'";
  if (type === "tsvector") return "''";
  return "null";
}

beforeAll(async () => {
  f = await testDatabase();
  const { rows } = await f.admin.query<Column & { table: string; view: boolean }>(`
    select c.relname as "table", c.relkind in ('v', 'm') as view, a.attname as name, format_type(a.atttypid, null) as type, t.typtype as kind,
      a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = '' as required,
      a.attname = 'tenant_id' or exists (select 1 from pg_constraint k join pg_attribute r on r.attrelid = k.confrelid and r.attnum = any (k.confkey)
        where k.contype = 'f' and k.conrelid = c.oid and k.confrelid = 'public.workspaces'::regclass and r.attname = 'tenant_id'
          and k.conkey[array_position(k.confkey, r.attnum)] = a.attnum) as ministry,
      a.attgenerated = '' and a.attidentity <> 'a' and has_column_privilege('harvest_app', c.oid, a.attnum, 'UPDATE') as writable
    from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    join pg_type t on t.oid = a.atttypid
    where c.relkind in ('r', 'p', 'v', 'm') and not c.relispartition order by c.relname, a.attnum`);
  const all = new Map<string, Table>();
  for (const { table, view, ...column } of rows) {
    if (!all.has(table)) all.set(table, { name: table, view, columns: [] });
    all.get(table)!.columns.push(column);
  }
  tables = [...all.values()].filter((table) => table.columns.some((column) => column.ministry));

  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    const checks = await client.query<{ t: string; c: string }>(`select conrelid::regclass::text as t, conname as c from pg_constraint
      where contype = 'c' and connamespace = 'public'::regnamespace and conrelid <> 0 and coninhcount = 0`);
    for (const check of checks.rows) await client.query(`alter table ${check.t} drop constraint ${quoted(check.c)}`);
    for (const side of ["a", "b"] as const) {
      await client.query("insert into users (id, name, email) values ($1, $1, $1 || '@example.invalid')", [owner[side]]);
    }
    // The two ministries and their owners first: many policies ask who belongs.
    const first = ["workspaces", "workspace_members"];
    const order = [...first.map((name) => tables.find((table) => table.name === name)!), ...tables.filter((table) => !first.includes(table.name))];
    for (const table of order.filter((table) => !table.view)) {
      for (const side of ["a", "b"] as const) {
        const columns: string[] = [], values: string[] = [];
        for (const column of table.columns) {
          const person = table.name === "workspace_members" && column.name === "user_id";
          const role = table.name === "workspace_members" && column.name === "role";
          if (!column.required && !column.ministry && !role) continue;
          columns.push(quoted(column.name));
          values.push(column.ministry ? `'${ministry[side]}'` : person ? `'${owner[side]}'` : role ? "'owner'" : literal(column));
        }
        try {
          await client.query(`insert into public.${quoted(table.name)} (${columns.join(", ")}) values (${values.join(", ")})`);
        } catch (error) { unseeded.push(`${table.name}: ${(error as Error).message}`); }
      }
    }
  } finally { await client.query("set session_replication_role = origin").catch(() => undefined); client.release(); }
}, 240_000);
afterAll(async () => { await f?.close(); });

/** What each ministry's owner, acting in their own ministry, gets of the other one's rows. */
async function reachedIn(probed: Table[]) {
  const reached: string[] = [];
  const client = await f.admin.connect();
  try {
    for (const table of probed) for (const [own, other] of [["a", "b"], ["b", "a"]] as const) {
      const name = `public.${quoted(table.name)}`, where = table.columns.filter((c) => c.ministry).map((c) => `${quoted(c.name)} = '${ministry[other]}'`).join(" or ");
      const set = table.columns.find((c) => c.writable && c.ministry) ?? table.columns.find((c) => c.writable);
      for (const action of actions) {
        if (table.view && action !== "select") continue;
        if (action === "update" && !set) continue;
        const statement = action === "select" ? `select count(*)::int n from ${name} where ${where}`
          : action === "delete" ? `delete from ${name} where ${where}`
            : `update ${name} set ${quoted(set!.name)} = ${quoted(set!.name)} where ${where}`;
        await client.query("begin");
        try {
          // Triggers off, so that what is measured is row security alone and no guard can hide an open policy.
          await client.query("set local session_replication_role = replica");
          await client.query("set local role harvest_app");
          await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [owner[own], ministry[own]]);
          const result = await client.query(statement);
          const rows = action === "select" ? result.rows[0].n as number : result.rowCount ?? 0;
          if (rows > 0 && !exceptions[table.name]?.allow.includes(action)) reached.push(`${action} ${table.name}`);
        } catch (error) {
          // Refused for want of a grant. Anything else means the question was not answered.
          if ((error as { code?: string }).code !== "42501") reached.push(`${action} ${table.name} failed: ${(error as Error).message}`);
        } finally { await client.query("rollback"); }
      }
    }
  } finally { client.release(); }
  return [...new Set(reached)];
}

describe("every table with a ministry id", () => {
  it("was found in the catalogue and has a row in both ministries", async () => {
    expect(tables.length).toBeGreaterThan(300);
    expect(unseeded).toEqual([]);
    for (const table of tables.filter((table) => !table.view)) {
      const column = quoted(table.columns.find((c) => c.ministry)!.name);
      const { rows: [{ n }] } = await f.admin.query(`select count(*)::int n from public.${quoted(table.name)} where ${column} in ($1, $2)`, [ministry.a, ministry.b]);
      expect([table.name, n >= 2]).toEqual([table.name, true]);
    }
  });

  it("has row security switched on and forced", async () => {
    const { rows } = await f.admin.query("select relname from pg_class where relname = any ($1) and relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not (relrowsecurity and relforcerowsecurity)",
      [tables.map((table) => table.name)]);
    expect(rows).toEqual([]);
  });

  it("gives one ministry's owner nothing of the other's: no read, change or delete", async () => {
    expect(await reachedIn(tables)).toEqual([]);
  }, 240_000);

  // Without this, a probe that silently reached nothing would read as a pass.
  it("does report a table whose row security is taken away", async () => {
    await f.admin.query("alter table public.contacts disable row level security");
    try {
      expect(await reachedIn(tables.filter((table) => table.name === "contacts"))).toEqual(["select contacts", "update contacts"]);
    } finally { await f.admin.query("alter table public.contacts enable row level security"); }
  });

  it("keeps no exception for a table that no longer exists or without a reason", () => {
    for (const [name, exception] of Object.entries(exceptions)) {
      expect([name, tables.some((table) => table.name === name), exception.reason.length > 20]).toEqual([name, true, true]);
    }
  });
});
