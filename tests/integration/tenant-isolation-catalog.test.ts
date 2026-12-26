import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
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
type Column = { name: string; type: string; kind: string; required: boolean; ministry: boolean; person: boolean; writable: boolean; insertable: boolean; generated: boolean };
type Table = { name: string; grants: Record<Action, boolean>; columns: Column[] };

const ministry = { a: randomUUID(), b: randomUUID() }, owner = { a: "isolation-owner-a", b: "isolation-owner-b" };
// One id per ministry for every uuid column, so that a row's parent (its doc, draft, community or connection) is that ministry's own row.
const thing = { a: randomUUID(), b: randomUUID() };
// A second connection, for mail: a mail marker is reached only through a mail connection, the calendar rows only through a calendar one.
const mailbox = { a: randomUUID(), b: randomUUID() };

/** Values some policy asks for, so that the row is one its own ministry can reach. */
const given: Record<string, Record<string, string>> = {
  campaign_draft_invitations: { status: "'pending'" },
  // A member sees only their own notices among a booking's mails (0410).
  booking_mails: { to_whom: "'member'" },
  campaign_drafts: { departments: "'{x}'" },
  // A money line is written only while its report waits for its finish (0331).
  campaign_reports: { status: "'review'" },
  campaign_responses: { status: "'verified'" },
  communities: { status: "'published'", chat_enabled: "true" },
  community_dm_participants: { left_at: "null" },
  community_memberships: { status: "'active'" },
  community_takedowns: { target_type: "'community'" },
  contact_source_events: { response_id: "null", crm_form_response_id: "null" },
  contacts: { merged_into_id: "null" },
  entitlements: { resource_type: "'community'" },
  giving_statement_rows: { gift_id: "null" },
  // Only a claim whose draft is not made yet can be removed (0333).
  linked_drafts: { target_id: "null" },
  office_connections: { kind: "'calendar'" },
  blog_external_destinations: { authorization: "'authorized'", health: "'healthy'" },
};

/** Where a policy accepts only one kind of change, that change; elsewhere a column is set to itself. */
const changes: Record<string, string> = { campaign_draft_invitations: "status = 'revoked', responded_at = now()", giving_statement_rows: "gift_id = gen_random_uuid()" };

/** What an insert policy asks of a new row beyond its ministry. */
const newRow: Record<string, Record<string, unknown>> = {
  blog_external_jobs: { operation: "check" },
  campaign_draft_invitations: { status: "pending", responded_at: null, accepted_by: null, department: "x" },
  campaign_drafts: { status: "draft", version: 1, campaign_id: null, finished_at: null },
  campaign_reports: { status: "draft" },
  community_notifications: { kind: "application" },
};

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
      a.attgenerated = '' and a.attidentity <> 'a' and has_column_privilege('harvest_app', c.oid, a.attnum, 'UPDATE') as writable,
      a.attgenerated = '' and has_column_privilege('harvest_app', c.oid, a.attnum, 'INSERT') as insertable,
      a.attgenerated <> '' as generated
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
          // A generated column is filled by the database (home_pins.record_id).
          if (column.generated) continue;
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

type Outcome = number | "refused" | { failed: string };

/** As `actor` in their own ministry: run `work` with triggers off, after `before` has prepared the row as the database owner; then undo all. */
async function inMinistry(actor: Side, before: (client: PoolClient) => Promise<[string, unknown[]] | null>): Promise<Outcome> {
  const client = await f.admin.connect();
  try {
    await client.query("begin");
    await client.query("set local session_replication_role = replica");
    const statement = await before(client);
    if (!statement) return { failed: "no row to work with" };
    await client.query("set local role harvest_app");
    await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [owner[actor], ministry[actor]]);
    return (await client.query(...statement)).rowCount ?? 0;
  } catch (error) {
    return (error as { code?: string }).code === "42501" ? "refused" : { failed: (error as Error).message };
  } finally { await client.query("rollback").catch(() => undefined); client.release(); }
}

/** Puts a ministry's own seeded row back, as the app: taken out first, so that no key is in the way and its parents are all there. */
function insert(table: Table, actor: Side, rowsOf: Side, asActor: boolean) {
  return inMinistry(actor, async (client) => {
    const name = `public.${quoted(table.name)}`;
    const where = table.columns.filter((c) => c.ministry).map((c) => `${quoted(c.name)} = '${ministry[rowsOf]}'`).join(" or ");
    const { rows } = await client.query(`delete from ${name} where ctid in (select ctid from ${name} where ${where} limit 1) returning to_jsonb(${quoted(table.name)}.*) as row`);
    if (!rows.length) return null;
    const row = rows[0].row as Record<string, unknown>;
    Object.assign(row, newRow[table.name]);
    if (asActor) for (const column of table.columns) if (column.person) row[column.name] = owner[actor];
    const columns = table.columns.filter((c) => c.insertable).map((c) => quoted(c.name)).join(", ");
    return [`insert into ${name} (${columns}) select ${columns} from jsonb_populate_record(null::${name}, $1)`, [JSON.stringify(row)]];
  });
}

/** Sets a ministry column of the actor's own row to `to`: their own (the control) or the other ministry. */
function move(table: Table, column: Column, actor: Side, to: Side) {
  return inMinistry(actor, async () => [`update public.${quoted(table.name)} set ${quoted(column.name)} = '${ministry[to]}' where ${quoted(column.name)} = '${ministry[actor]}'`, []]);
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

/** Writing into another ministry: a new row, and moving one of one's own there. Each with its control in one's own. */
async function probeWrites() {
  const reached: string[] = [], notProven: string[] = [];
  const count = { insert: { proven: 0, refused: 0 }, move: { proven: 0, refused: 0 } };
  const wrote = (result: Outcome) => typeof result === "object" || (typeof result === "number" && result > 0);
  const own = (result: Outcome) => typeof result === "number" && result > 0;
  for (const table of tables) {
    const ministryColumns = table.columns.filter((c) => c.ministry);
    if (!ministryColumns.some((c) => c.insertable)) count.insert.refused++;
    else {
      let controlled = true;
      for (const [actor, other] of [["a", "b"], ["b", "a"]] as const) {
        const control = await insert(table, actor, actor, false);
        if (!own(control)) controlled = false;
        // The other ministry's row as it was, and the same row carrying the actor as its person.
        for (const asActor of [false, true]) {
          const cross = await insert(table, actor, other, asActor);
          if (wrote(cross)) reached.push(`insert ${table.name}${typeof cross === "object" ? `: ${cross.failed}` : ""}`);
        }
      }
      if (controlled) count.insert.proven++; else notProven.push(`insert ${table.name}`);
    }
    for (const column of ministryColumns) {
      if (!column.writable) { count.move.refused++; continue; }
      let controlled = true;
      for (const [actor, other] of [["a", "b"], ["b", "a"]] as const) {
        const control = await move(table, column, actor, actor), cross = await move(table, column, actor, other);
        if (!own(control)) controlled = false;
        if (wrote(cross)) reached.push(`move ${table.name}.${column.name}${typeof cross === "object" ? `: ${cross.failed}` : ""}`);
      }
      if (controlled) count.move.proven++; else notProven.push(`move ${table.name}.${column.name}`);
    }
  }
  return { reached: [...new Set(reached)], notProven, count };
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

  // An error other than a refusal means the row got past row security, so it counts as written.
  it("lets nobody write a row into another ministry, or move one there", async () => {
    const result = await probeWrites();
    console.info(`isolation writes: insert ${result.count.insert.proven} proven with a control, ${result.count.insert.refused} refused by grant; move ${result.count.move.proven} proven, ${result.count.move.refused} refused by grant; ${result.notProven.length} unproven`);
    expect(result.reached).toEqual([]);
    expect(result.notProven).toEqual([]);
  }, 240_000);

  // The cross-ministry statement does report a row it can reach.
  it("does report a table whose row security is taken away", async () => {
    await f.admin.query("alter table public.contacts disable row level security");
    try {
      const contacts = tables.filter((table) => table.name === "contacts");
      expect((await probe(contacts)).reached).toEqual(["select contacts", "update contacts"]);
      // And the write side: with no row security, a row written into the other ministry is reported.
      expect(await insert(contacts[0], "a", "b", false)).toBe(1);
    } finally { await f.admin.query("alter table public.contacts enable row level security"); }
  });
});
