// Brings the cf-staging database from 0256 to the newest migration (docs/setup/production-migrations.md, "Staging from 0256").
// This machine reaches Neon only over HTTPS, so everything that changes the database travels as ONE statement: a DO block that runs every pending
// migration with EXECUTE, records them as Drizzle would, and checks itself. One statement cannot half-apply.
import { readMigrationFiles } from "drizzle-orm/migrator";

export type Query = { sql: string; params?: unknown[] };
/** Runs the queries in one transaction, each as a single command (as Neon's /sql does), and returns each one's rows. */
export type Execute = (queries: Query[], options: { readOnly: boolean }) => Promise<Record<string, unknown>[][]>;

export type Target = {
  host: string; database: string; owner: string;
  /** The Neon branch the database must say it is on, where it says anything. */ branch: string;
  /** Where the database is expected to stand before the run. */ rows: number; lastWhen: number;
};

/** The one database this tool may change: the Cloudflare staging copy, on its direct endpoint. Nothing else, production included, is accepted. */
export const stagingTarget: Target = {
  host: "ep-royal-firefly-ba0hg29h.c-8.eu-central-1.aws.neon.tech", database: "harvest", owner: "harvest_owner",
  branch: "br-dry-cell-bau25uuk", rows: 248, lastWhen: 1797679399379,
};

/** A reason to stop, said plainly. Nothing has been changed when one is thrown before the run. */
export class Stop extends Error {}

/**
 * Parses optional `--expected-rows=<int>` and `--expected-last-when=<int>` flags to override the baseline guard
 * for incremental staging batches past 0256. Fails closed on partial, duplicate, or malformed flags.
 */
export function resolveTarget(argv: readonly string[], base: Target = stagingTarget): Target {
  const rowsFlags = argv.filter((arg) => arg === "--expected-rows" || arg.startsWith("--expected-rows="));
  const lastWhenFlags = argv.filter((arg) => arg === "--expected-last-when" || arg.startsWith("--expected-last-when="));
  if (!rowsFlags.length && !lastWhenFlags.length) return base;
  if (rowsFlags.length !== 1 || lastWhenFlags.length !== 1) {
    throw new Stop("Supply both --expected-rows=<int> and --expected-last-when=<int> exactly once.");
  }
  const parsePositiveInt = (flag: string, name: string): number => {
    const prefix = `${name}=`;
    if (!flag.startsWith(prefix)) throw new Stop(`Use ${name}=<positive integer>.`);
    const raw = flag.slice(prefix.length);
    if (!/^[1-9]\d*$/.test(raw)) throw new Stop(`${name} must be a positive integer.`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value <= 0) throw new Stop(`${name} must be a safe positive integer.`);
    return value;
  };
  return {
    ...base,
    rows: parsePositiveInt(rowsFlags[0]!, "--expected-rows"),
    lastWhen: parsePositiveInt(lastWhenFlags[0]!, "--expected-last-when"),
  };
}

export function checkAddress(address: string | undefined, target: Target = stagingTarget) {
  if (!address) throw new Stop("Set STAGING_OWNER_DATABASE_URL to the staging owner's direct connection string.");
  let url: URL;
  try { url = new URL(address); } catch { throw new Stop("STAGING_OWNER_DATABASE_URL is not a connection string."); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Stop("STAGING_OWNER_DATABASE_URL is not a PostgreSQL connection string.");
  if (url.hostname !== target.host) throw new Stop(`This tool only runs against the staging endpoint ${target.host} (direct, not pooled). The address given is a different host.`);
  if (decodeURIComponent(url.pathname.slice(1)) !== target.database) throw new Stop(`This tool only runs against the database "${target.database}".`);
  if (decodeURIComponent(url.username) !== target.owner) throw new Stop(`This tool only runs as ${target.owner}, the owner of the tables.`);
}

export type Migration = { hash: string; when: number; statements: string[] };
export function migrationsFrom(folder: string): Migration[] {
  return readMigrationFiles({ migrationsFolder: folder }).map((file) => ({ hash: file.hash, when: file.folderMillis, statements: file.sql.filter((text) => text.trim()) }));
}

/** The migrations still to apply, once the folder agrees with what the database is expected to hold. */
export function pendingAfter(migrations: Migration[], target: Target) {
  const applied = migrations.slice(0, target.rows), pending = migrations.slice(target.rows);
  if (applied.length !== target.rows || applied.at(-1)?.when !== target.lastWhen) throw new Stop("This checkout's migrations do not line up with what staging is expected to hold.");
  // Drizzle skips, without a word, anything dated at or before the newest recorded migration.
  if (pending.some((entry, at) => entry.when <= (at ? pending[at - 1]!.when : target.lastWhen))) throw new Stop("A pending migration is dated out of order, so it would be skipped.");
  return pending;
}

const one = <T>(rows: Record<string, unknown>[]) => rows[0] as T;

/** The read-only look: every condition the run relies on. Returns what it saw, with a plain sentence for each difference. */
export async function look(execute: Execute, target: Target) {
  const queries: Query[] = [
    { sql: `select current_database() as database, current_user as who, current_setting('neon.branch_id', true) as branch, current_setting('server_encoding') as encoding,
        current_setting('server_version') as version, has_database_privilege(current_user, current_database(), 'CREATE') as can_create,
        (select datcollate from pg_database where datname = current_database()) as collation,
        exists(select 1 from pg_roles where rolname = 'harvest_app' and not rolsuper and not rolbypassrls) as app_role,
        exists(select 1 from pg_roles where rolname = 'harvest_worker') as worker_role,
        exists(select 1 from pg_available_extensions where name = 'btree_gist') as btree_gist` },
    { sql: `select count(*)::int as rows, max(created_at)::text as last from drizzle.__drizzle_migrations` },
    { sql: `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
        where c.relkind in ('r','p','v','m','S') and pg_get_userbyid(c.relowner) <> current_user
          and not exists(select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e') order by 1 limit 10` },
    { sql: `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
        where pg_get_userbyid(p.proowner) <> current_user
          and not exists(select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e') order by 1 limit 10` },
  ];
  const [facts, journal, tables, functions] = await execute(queries, { readOnly: true });
  const seen = one<{ database: string; who: string; branch: string | null; encoding: string; version: string; can_create: boolean; collation: string; app_role: boolean; worker_role: boolean; btree_gist: boolean }>(facts!);
  const state = one<{ rows: number; last: string | null }>(journal!);
  const wrong: string[] = [];
  if (seen.database !== target.database) wrong.push(`The database is "${seen.database}", not "${target.database}".`);
  if (seen.who !== target.owner) wrong.push(`Connected as ${seen.who}, not ${target.owner}.`);
  if (seen.branch && seen.branch !== target.branch) wrong.push(`The database says it is on branch ${seen.branch}, not ${target.branch}.`);
  if (state.rows !== target.rows) wrong.push(`The journal has ${state.rows} rows; ${target.rows} were expected.`);
  if (Number(state.last) !== target.lastWhen) wrong.push(`The newest recorded migration is dated ${state.last}; ${target.lastWhen} was expected.`);
  if (tables!.length) wrong.push(`${target.owner} does not own: ${tables!.map((row) => row.name).join(", ")}.`);
  if (functions!.length) wrong.push(`${target.owner} does not own these functions: ${functions!.map((row) => row.name).join(", ")}.`);
  if (!seen.can_create) wrong.push(`${target.owner} may not create in this database.`);
  if (!seen.app_role) wrong.push("harvest_app is missing, or is allowed to get past row security.");
  if (!seen.worker_role) wrong.push("harvest_worker does not exist.");
  if (!seen.btree_gist) wrong.push("The btree_gist extension is not available.");
  if (seen.encoding !== "UTF8") wrong.push(`The database encoding is ${seen.encoding}, not UTF8.`);
  return { seen, state, wrong };
}

/** Counts every table's rows into the temporary table. The owner is held by forced row security too, so it is lifted for the count and put back. */
const countRows = (column: "before" | "after") => `
  FOR t IN SELECT c.oid::regclass AS name, c.relname, c.relforcerowsecurity AS forced FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    WHERE c.relkind IN ('r','p') AND NOT c.relispartition ORDER BY c.relname LOOP
    IF t.forced THEN EXECUTE format('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY', t.name); END IF;
    EXECUTE format('SELECT count(*) FROM %s', t.name) INTO n;
    IF t.forced THEN EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t.name); END IF;
    INSERT INTO hv_counts(table_name, ${column}) VALUES (t.relname, n) ON CONFLICT (table_name) DO UPDATE SET ${column} = excluded.${column};
  END LOOP;`;

/** The whole run as one statement. `rehearse` does everything and then raises, so nothing is kept. */
export function runStatement(pending: Migration[], target: Target, rehearse: boolean) {
  const statements = pending.flatMap((migration) => migration.statements);
  if (statements.some((text) => text.includes("$hv_"))) throw new Stop("A migration uses a quoting tag this tool reserves.");
  if (pending.some((migration) => !/^[0-9a-f]{64}$/.test(migration.hash) || !Number.isSafeInteger(migration.when))) throw new Stop("A migration's record is not in the expected form.");
  return `DO $hv_run$
DECLARE t record; n bigint; report text;
BEGIN
  PERFORM set_config('lock_timeout', '10s', true);
  PERFORM pg_advisory_xact_lock(hashtext('harvest:staging-migrate'));
  IF (SELECT count(*) FROM drizzle.__drizzle_migrations) <> ${Number(target.rows)} OR (SELECT max(created_at) FROM drizzle.__drizzle_migrations) <> ${Number(target.lastWhen)} THEN
    RAISE EXCEPTION 'hv: the database changed since the look';
  END IF;
  CREATE TEMPORARY TABLE hv_counts(table_name text PRIMARY KEY, before bigint, after bigint) ON COMMIT DROP;${countRows("before")}
${statements.map((text) => `  EXECUTE $hv_sql$${text}\n$hv_sql$;`).join("\n")}
  INSERT INTO drizzle.__drizzle_migrations(hash, created_at) VALUES
    ${pending.map((migration) => `('${migration.hash}', ${migration.when})`).join(",\n    ")};${countRows("after")}
${rehearse ? `  SELECT string_agg(table_name || ':' || coalesce(before::text, '-') || ':' || coalesce(after::text, '-'), ',' ORDER BY table_name) INTO report FROM hv_counts;
  RAISE EXCEPTION 'hv-rehearsed %', report;` : ""}
END $hv_run$`;
}

export type Count = { table: string; before: number | null; after: number | null };
const settings: Query = { sql: "select set_config('lock_timeout', '10s', true), set_config('statement_timeout', '10min', true)" };

/** Applies (or rehearses) the pending migrations, all or nothing. Returns every table's rows before and after. */
export async function run(execute: Execute, pending: Migration[], target: Target, options: { rehearse: boolean }): Promise<Count[]> {
  const statement: Query = { sql: runStatement(pending, target, options.rehearse) };
  if (options.rehearse) {
    try { await execute([settings, statement], { readOnly: false }); }
    catch (error) {
      const report = error instanceof Error ? /hv-rehearsed (.*)$/s.exec(error.message)?.[1] : undefined;
      if (report === undefined) throw error;
      return report.split(",").map((entry) => { const [table, before, after] = entry.split(":"); return { table: table!, before: before === "-" ? null : Number(before), after: after === "-" ? null : Number(after) }; });
    }
    throw new Stop("The rehearsal was not rolled back. Check the database before doing anything else.");
  }
  const results = await execute([settings, statement, { sql: 'select table_name as "table", before::text as before, after::text as after from hv_counts order by 1' }], { readOnly: false });
  return results[2]!.map((row) => ({ table: String(row.table), before: row.before === null ? null : Number(row.before), after: row.after === null ? null : Number(row.after) }));
}

/** After a run: the journal, who owns the functions, and row security. */
export async function verify(execute: Execute, migrations: Migration[]) {
  const [journal, owners, unforced] = await execute([
    { sql: `select count(*)::int as rows, max(created_at)::text as last from drizzle.__drizzle_migrations` },
    { sql: `select pg_get_userbyid(p.proowner) as owner, count(*)::int as functions from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
        where not exists(select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e') group by 1 order by 1` },
    { sql: `select c.relname as name, exists(select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as ministry
        from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
        where c.relkind in ('r','p') and not (c.relrowsecurity and c.relforcerowsecurity) order by 1` },
  ], { readOnly: true });
  const state = one<{ rows: number; last: string }>(journal!);
  const complete = state.rows === migrations.length && Number(state.last) === migrations.at(-1)!.when;
  return { state, complete, owners: owners as { owner: string; functions: number }[],
    unprotected: (unforced as { name: string; ministry: boolean }[]).filter((row) => row.ministry).map((row) => row.name),
    unforced: (unforced as { name: string; ministry: boolean }[]).filter((row) => !row.ministry).map((row) => row.name) };
}
