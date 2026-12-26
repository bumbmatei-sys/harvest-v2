import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import { testDatabase } from "../database";
import { Stop, checkAddress, look, migrationsFrom, pendingAfter, run, stagingTarget, verify, type Execute, type Target } from "../../scripts/lib/staging-migrate";

// The staging tool against a local database standing where staging stands (0256, a restricted owner, forced row security, some rows), reached as
// Neon's /sql reaches it: one transaction, one command per query (the extended protocol refuses more).
let fixture: Awaited<ReturnType<typeof testDatabase>>, root: Pool, owned: Pool, execute: Execute, target: Target;
const name = `harvest_test_stg_${randomBytes(6).toString("hex")}`, owner = `stg_owner_${randomBytes(6).toString("hex")}`;
const migrations = migrationsFrom("drizzle");
const tenant = "11111111-1111-4111-8111-111111111111";

beforeAll(async () => {
  // The newest schema, applied by Drizzle's own migrator, to compare against.
  fixture = await testDatabase();
  // The same local server as the fixture, whether it was given or started for this run.
  const address = new URL((fixture.admin as unknown as { options: { connectionString: string } }).options.connectionString);
  root = new Pool({ connectionString: address.toString(), max: 1 });
  await root.query(`CREATE ROLE ${owner} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
  await root.query(`CREATE DATABASE ${name} OWNER ${owner}`);
  address.pathname = `/${name}`;
  owned = new Pool({ connectionString: address.toString(), max: 1 });
  await owned.query(`SET ROLE ${owner}`);
  const folder = await mkdtemp(join(tmpdir(), "harvest-stg-"));
  try {
    await cp("drizzle", folder, { recursive: true });
    const journal = JSON.parse(await readFile(join(folder, "meta/_journal.json"), "utf8"));
    journal.entries = journal.entries.slice(0, stagingTarget.rows);
    await writeFile(join(folder, "meta/_journal.json"), JSON.stringify(journal));
    await migrate(drizzle(owned), { migrationsFolder: folder });
  } finally { await rm(folder, { recursive: true, force: true }); }
  // Rows written as the superuser, so row security doesn't get in the way of the seed.
  await owned.query("RESET ROLE");
  await owned.query("insert into users (id, name, email) select 'stg-' || n, 'Person ' || n, 'stg-' || n || '@example.invalid' from generate_series(1, 6) n");
  await owned.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Staging ministry', 'stg-1')", [tenant]);
  await owned.query("insert into workspace_members (tenant_id, user_id, role_id) values ($1, 'stg-1', 'owner'), ($1, 'stg-2', 'member')", [tenant]);
  await owned.query("insert into contacts (tenant_id, name) select $1, 'Contact ' || n from generate_series(1, 25) n", [tenant]);
  await owned.query("insert into events (tenant_id, id, title, description, time_zone, starts_at, ends_at, status, created_by) values ($1, gen_random_uuid(), 'Sunday', '', 'UTC', now(), now() + interval '1 hour', 'published', 'stg-1')", [tenant]);
  await owned.query(`SET ROLE ${owner}`);
  execute = async (queries, options) => {
    const client = await owned.connect();
    try {
      await client.query(options.readOnly ? "BEGIN READ ONLY" : "BEGIN");
      const results = [];
      for (const query of queries) results.push((await client.query<Record<string, unknown>>({ text: query.sql, values: query.params ?? [], queryMode: "extended" } as import("pg").QueryConfig)).rows);
      await client.query("COMMIT");
      return results;
    } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  };
  target = { ...stagingTarget, database: name, owner };
}, 600_000);

afterAll(async () => {
  await owned?.end();
  if (root) { await root.query(`DROP DATABASE IF EXISTS ${name}`); await root.query(`DROP ROLE IF EXISTS ${owner}`); await root.end(); }
  await fixture?.close();
});

const recorded = async () => (await owned.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n as number;
/** The schema without anything that names the owning role, which differs between the two databases. */
const shape = async (pool: Pool) => (await pool.query(`
  select 'column ' || table_name || '.' || column_name || ' ' || data_type as item from information_schema.columns where table_schema = 'public'
  union all select 'function ' || p.oid::regprocedure::text || ' ' || md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
  union all select 'policy ' || tablename || ' ' || policyname || ' ' || md5(coalesce(qual, '') || coalesce(with_check, '')) from pg_policies where schemaname = 'public' and policyname !~ 'hc06b_owner|stg_owner'
  union all select 'index ' || indexname from pg_indexes where schemaname = 'public'
  union all select 'rls ' || relname || ' ' || relrowsecurity || ' ' || relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public' where relkind = 'r'
  order by 1`)).rows.map((row) => row.item as string);

it("refuses any address but the staging owner's direct one, without repeating it", () => {
  const good = `postgresql://${stagingTarget.owner}:secret-word@${stagingTarget.host}/${stagingTarget.database}?sslmode=require`;
  expect(() => checkAddress(good)).not.toThrow();
  for (const bad of [undefined, "nonsense", good.replace("ba0hg29h.", "ba0hg29h-pooler."), good.replace("ep-royal-firefly-ba0hg29h", "ep-some-production"), good.replace("/harvest?", "/other?"), good.replace("harvest_owner:", "harvest_app:")]) {
    let message = "";
    try { checkAddress(bad); } catch (error) { expect(error).toBeInstanceOf(Stop); message = (error as Error).message; }
    expect(message).not.toBe("");
    expect(message).not.toContain("secret-word");
  }
});

it("looks without changing, and says what differs", async () => {
  expect((await look(execute, target)).wrong).toEqual([]);
  const wrong = (await look(execute, { ...target, rows: 247, lastWhen: 1, database: "elsewhere" })).wrong.join(" ");
  expect(wrong).toContain("248 rows");
  expect(wrong).toContain("elsewhere");
  expect(await recorded()).toBe(248);
});

it("keeps nothing when one statement fails, and nothing from a rehearsal", async () => {
  const pending = pendingAfter(migrations, target), before = await shape(owned);
  const broken = [...pending.slice(0, -1), { ...pending.at(-1)!, statements: ["SELECT 1 FROM no_such_table"] }];
  await expect(run(execute, broken, target, { rehearse: false })).rejects.toThrow("no_such_table");
  const counts = await run(execute, pending, target, { rehearse: true });
  expect(counts.find((row) => row.table === "contacts")).toEqual({ table: "contacts", before: 25, after: 25 });
  expect(await recorded()).toBe(248);
  expect(await shape(owned)).toEqual(before);
}, 600_000);

it("applies everything in one go and matches what Drizzle's migrator builds", async () => {
  const pending = pendingAfter(migrations, target);
  const started = performance.now();
  const counts = await run(execute, pending, target, { rehearse: false });
  process.stdout.write(`STAGING RUN ${pending.length} migrations in ${Math.round(performance.now() - started)} ms\n`);
  for (const table of ["users", "workspaces", "workspace_members", "contacts", "events"]) {
    const row = counts.find((entry) => entry.table === table)!;
    expect([table, row.after]).toEqual([table, row.before]);
    expect(row.before).toBeGreaterThan(0);
  }
  expect(await recorded()).toBe(migrations.length);
  const rows = async (pool: Pool) => (await pool.query("select hash, created_at from drizzle.__drizzle_migrations order by created_at")).rows;
  expect(await rows(owned)).toEqual(await rows(fixture.admin));
  expect(await shape(owned)).toEqual(await shape(fixture.admin));
  const after = await verify(execute, migrations);
  expect(after).toMatchObject({ complete: true, unprotected: [] });
  expect(after.owners.map((row) => row.owner)).toEqual([owner]);
  // A second run stops before it touches anything.
  await expect(run(execute, pending, target, { rehearse: false })).rejects.toThrow("changed since the look");
}, 600_000);
