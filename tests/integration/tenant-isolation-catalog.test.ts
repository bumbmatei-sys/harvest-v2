import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";

// U01-01: no ministry can read, change or delete another's rows, for every table that carries a ministry id. The tables come from the database
// catalogue, so a new one is covered, or fails here, without anybody listing it.
//
// Every "nothing came back" is paired with a control: the SAME statement, by the owner of the ministry whose row it is, must reach it. A table and
// action therefore counts as one of two things: PROVEN (its own ministry reaches the row, the other does not) or REFUSED (the app role has no grant
// for it at all). Anything else fails unless listed in `unproven` with its reason.
//
// Synthetic values only: one row per ministry in each table, written with foreign keys and triggers off and check constraints dropped, since only
// row security is under test. Not covered here: what a lower role sees; a policy that opens a row for some other value (a published status); and a
// request that names a ministry the person does not belong to as the current one (the module tests and the application's membership check).

/** Table and action pairs whose control cannot reach the row. Every entry needs its reason. */
const unproven: Record<string, string> = {};

const actions = ["select", "update", "delete"] as const;
type Action = typeof actions[number];
type Side = "a" | "b";
type Column = { name: string; type: string; kind: string; required: boolean; ministry: boolean; person: boolean; writable: boolean };
type Table = { name: string; grants: Record<Action, boolean>; columns: Column[] };

const ministry = { a: randomUUID(), b: randomUUID() }, owner = { a: "isolation-owner-a", b: "isolation-owner-b" };
// One id per ministry for every uuid column, so that a row's parent (its doc, draft, community or connection) is that ministry's own row.
const thing = { a: randomUUID(), b: randomUUID() };
// A second connection, for mail: a mail marker is reached only through a mail connection, the calendar rows only through a calendar one.
const mailbox = { a: randomUUID(), b: randomUUID() };

/** Values some policy asks for, so that the row is one its own ministry can reach. */
const given: Record<string, Record<string, string>> = {
  campaign_draft_invitations: { status: "'pending'" },
  campaign_responses: { status: "'verified'" },
  communities: { status: "'published'", chat_enabled: "true" },
  community_dm_participants: { left_at: "null" },
  community_memberships: { status: "'active'" },
  community_takedowns: { target_type: "'community'" },
  contact_source_events: { response_id: "null", crm_form_response_id: "null" },
  contacts: { merged_into_id: "null" },
  entitlements: { resource_type: "'community'" },
  giving_statement_rows: { gift_id: "null" },
  office_connections: { kind: "'calendar'" },
};

/** Where a policy accepts only one kind of change, that change; elsewhere a column is set to itself. */
const changes: Record<string, string> = { campaign_draft_invitations: "status = 'revoked', responded_at = now()", giving_statement_rows: "gift_id = gen_random_uuid()" };

let f: Awaited<ReturnType<typeof testDatabase>>, tables: Table[] = [];
const unseeded: string[] = [];
let serial = 0;
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

// A value for a column, by its type.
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
  if (type === "inet") return "'127.0.0.1'";
  if (type === "interval") return "'1 day'";
  if (type === "tsvector") return "''";
  return "null";
}

beforeAll(async () => {
  f = await testDatabase();
  const { rows } = await f.admin.query<Column & { table: string; can_select: boolean; can_delete: boolean }>(`
    select c.relname as "table", has_any_column_privilege('harvest_app', c.oid, 'SELECT') as can_select, has_table_privilege('harvest_app', c.oid, 'DELETE') as can_delete,
      a.attname as name, format_type(a.atttypid, null) as type, t.typtype as kind,
      a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = '' as required,
      a.attname = 'tenant_id' or exists (select 1 from pg_constraint k join pg_attribute r on r.attrelid = k.confrelid and r.attnum = any (k.confkey)
        where k.contype = 'f' and k.conrelid = c.oid and k.confrelid = 'public.workspaces'::regclass and r.attname = 'tenant_id'
          and k.conkey[array_position(k.confkey, r.attnum)] = a.attnum) as ministry,
      format_type(a.atttypid, null) = 'text' and (a.attname ~ '(^(user_id|account_id|owner_id|author_id|recipient_id|member_id|person_id|actor_id|reader_id|uploader_id|created_by|updated_by)|_user_id)$'
        or exists (select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = c.oid and k.confrelid = 'public.users'::regclass and a.attnum = any (k.conkey))) as person,
      a.attgenerated = '' and a.attidentity <> 'a' and has_column_privilege('harvest_app', c.oid, a.attnum, 'UPDATE') as writable
    from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    join pg_type t on t.oid = a.atttypid
    where c.relkind in ('r', 'p', 'v', 'm') and not c.relispartition order by c.relname, a.attnum`);
  const all = new Map<string, Table>();
  for (const { table, can_select, can_delete, ...column } of rows) {
    if (!all.has(table)) all.set(table, { name: table, grants: { select: can_select, update: false, delete: can_delete }, columns: [] });
    all.get(table)!.columns.push(column);
    if (column.writable) all.get(table)!.grants.update = true;
  }
  tables = [...all.values()].filter((table) => table.columns.some((column) => column.ministry));

  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    const checks = await client.query<{ t: string; c: string }>(`select conrelid::regclass::text as t, conname as c from pg_constraint
      where contype = 'c' and connamespace = 'public'::regnamespace and conrelid <> 0 and coninhcount = 0`);
    for (const check of checks.rows) await client.query(`alter table ${check.t} drop constraint ${quoted(check.c)}`);
    for (const side of ["a", "b"] as const) await client.query("insert into users (id, name, email) values ($1, $1, $1 || '@example.invalid')", [owner[side]]);
    for (const table of tables) {
      for (const side of ["a", "b"] as const) {
        const columns: string[] = [], values: string[] = [];
        for (const column of table.columns) {
          const value = given[table.name]?.[column.name]
            ?? (column.ministry ? `'${ministry[side]}'` : column.person ? `'${owner[side]}'`
              : table.name === "workspace_members" && column.name === "role_id" ? "'owner'" : undefined);
          const linked = column.type === "uuid" && /^(id|.*_id)$/.test(column.name);
          if (value === undefined && !column.required && !linked && !/expires|_until$/.test(column.name)) continue;
          columns.push(quoted(column.name));
          values.push(value ?? literal(column, side));
        }
        try {
          await client.query(`insert into public.${quoted(table.name)} (${columns.join(", ")}) values (${values.join(", ")})`);
        } catch (error) { unseeded.push(`${table.name}: ${(error as Error).message}`); }
      }
    }
    for (const side of ["a", "b"] as const) {
      await client.query("insert into office_connections select (jsonb_populate_record(c, jsonb_build_object('id', $1::text, 'kind', 'mail'))).* from office_connections c where tenant_id = $2", [mailbox[side], ministry[side]]);
      await client.query("update office_thread_markers set connection_id = $1 where tenant_id = $2", [mailbox[side], ministry[side]]);
    }
  } finally { await client.query("set session_replication_role = origin").catch(() => undefined); client.release(); }
}, 240_000);
afterAll(async () => { await f?.close(); });

/** How many of one ministry's rows the owner of `actor`, acting in their own ministry, reaches with `action`. "refused": the database said no. */
async function reach(table: Table, action: Action, actor: Side, rowsOf: Side): Promise<number | "refused" | { failed: string }> {
  const name = `public.${quoted(table.name)}`;
  const where = table.columns.filter((c) => c.ministry).map((c) => `${quoted(c.name)} = '${ministry[rowsOf]}'`).join(" or ");
  const set = table.columns.find((c) => c.writable && c.ministry) ?? table.columns.find((c) => c.writable);
  const statement = action === "select" ? `select count(*)::int n from ${name} where ${where}`
    : action === "delete" ? `delete from ${name} where ${where}`
      : `update ${name} set ${changes[table.name] ?? `${quoted(set!.name)} = ${quoted(set!.name)}`} where ${where}`;
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    // Triggers off, so that what is measured is row security alone and no guard can hide an open policy.
    await client.query("set local session_replication_role = replica");
    await client.query("set local role harvest_app");
    await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [owner[actor], ministry[actor]]);
    const result = await client.query(statement);
    return action === "select" ? result.rows[0].n as number : result.rowCount ?? 0;
  } catch (error) {
    return (error as { code?: string }).code === "42501" ? "refused" : { failed: (error as Error).message };
  } finally { await client.query("rollback").catch(() => undefined); client.release(); }
}

async function probe(probed: Table[]) {
  const reached: string[] = [], notProven: string[] = [], failed: string[] = [];
  let proven = 0, refused = 0;
  for (const table of probed) for (const action of actions) {
    if (!table.grants[action]) { refused++; continue; }
    let controlled = true;
    for (const [actor, other] of [["a", "b"], ["b", "a"]] as const) {
      const own = await reach(table, action, actor, actor), cross = await reach(table, action, actor, other);
      for (const result of [own, cross]) if (typeof result === "object") failed.push(`${action} ${table.name}: ${result.failed}`);
      if (typeof cross === "number" && cross > 0) reached.push(`${action} ${table.name}`);
      if (!(typeof own === "number" && own > 0 && cross === 0)) controlled = false;
    }
    if (controlled) proven++; else notProven.push(`${action} ${table.name}`);
  }
  return { reached: [...new Set(reached)], notProven, failed: [...new Set(failed)], proven, refused };
}

describe("every table with a ministry id", () => {
  it("was found in the catalogue and has a row in both ministries", async () => {
    expect(tables.length).toBeGreaterThan(300);
    expect(unseeded).toEqual([]);
    for (const table of tables) {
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

  it("is reached by its own ministry and by no other, or is refused to the app outright", async () => {
    const result = await probe(tables);
    console.info(`isolation: ${tables.length} tables, ${tables.length * actions.length} table actions; ${result.proven} proven with a control, ${result.refused} refused by grant, ${result.notProven.length} unproven`);
    expect(result.reached).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.notProven).toEqual(Object.keys(unproven));
    expect(result.proven + result.refused + result.notProven.length).toBe(tables.length * actions.length);
  }, 240_000);

  // The cross-ministry statement does report a row it can reach.
  it("does report a table whose row security is taken away", async () => {
    await f.admin.query("alter table public.contacts disable row level security");
    try {
      expect((await probe(tables.filter((table) => table.name === "contacts"))).reached).toEqual(["select contacts", "update contacts"]);
    } finally { await f.admin.query("alter table public.contacts enable row level security"); }
  });
});
