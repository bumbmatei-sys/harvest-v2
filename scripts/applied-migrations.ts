import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";

// U01-02: what a database has applied, compared with drizzle/ in this checkout. Reads only.

type Query = { query(text: string): Promise<{ rows: Record<string, unknown>[] }> };

/** The limits migration 0114 sets for the two runtime logins, as PostgreSQL stores them. */
export const statementTimeouts = { harvest_app: "20s", harvest_worker: "60s" } as const;

export async function compareMigrations(db: Query, folder = "drizzle") {
  const tags = (JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8")) as { entries: { tag: string }[] }).entries.map((entry) => entry.tag);
  const repo = readMigrationFiles({ migrationsFolder: folder }).map((migration, at) => ({ tag: tags[at], hash: migration.hash, when: migration.folderMillis }));
  const { rows } = await db.query("select hash, created_at::text as created_at from drizzle.__drizzle_migrations");
  const applied = new Set(rows.map((row) => row.hash as string));
  const last = rows.reduce((max, row) => Math.max(max, Number(row.created_at)), 0);
  const known = new Set(repo.map((migration) => migration.hash));
  const missing = repo.filter((migration) => !applied.has(migration.hash));

  const settings = await db.query(`select r.rolname as role, c.setting from pg_db_role_setting s
    join pg_roles r on r.oid = s.setrole join pg_database d on d.oid = s.setdatabase and d.datname = current_database()
    cross join unnest(s.setconfig) as c(setting)`);
  const timeouts = Object.entries(statementTimeouts).map(([role, expected]) => {
    const set = settings.rows.find((row) => row.role === role && (row.setting as string).startsWith("statement_timeout="));
    return { role, expected, actual: set ? (set.setting as string).split("=")[1] : null };
  });

  return {
    repo: repo.length, applied: rows.length, lastApplied: last, lastInRepo: Math.max(...repo.map((migration) => migration.when)),
    /** Not applied yet; the next migration run applies these. */
    pending: missing.filter((migration) => migration.when > last).map((migration) => migration.tag),
    /** Not applied and never will be: their `when` is not later than one already applied, so a migration run passes them by. */
    skipped: missing.filter((migration) => migration.when <= last).map((migration) => migration.tag),
    /** Applied rows whose content matches no file here: another branch, or a file edited after it ran. */
    unknown: rows.filter((row) => !known.has(row.hash as string)).map((row) => Number(row.created_at)),
    timeouts,
  };
}

export const matches = (report: Awaited<ReturnType<typeof compareMigrations>>) =>
  !report.pending.length && !report.skipped.length && !report.unknown.length && report.applied === report.repo &&
  report.timeouts.every((timeout) => timeout.actual === timeout.expected);
