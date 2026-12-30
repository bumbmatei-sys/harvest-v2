// U01-11: compares what two databases hold, table by table, for a restore drill; and lists backup branches past their 30 days. Reads only.

type Query = { query(text: string): Promise<{ rows: Record<string, unknown>[] }> };
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Rows and an order-independent checksum for every table, and every sequence's position. The connection must see every row. */
export async function contents(db: Query) {
  await db.query("set row_security = off");
  await db.query("set timezone = 'UTC'");
  const found = new Map<string, string>();
  const tables = await db.query(`select n.nspname as schema, c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'm') and n.nspname in ('public', 'drizzle') order by 1, 2`);
  for (const { schema, name } of tables.rows as { schema: string; name: string }[]) {
    const { rows: [row] } = await db.query(`select count(*)::text as n, coalesce(sum(hashtextextended(t::text, 0)::numeric), 0)::text as checksum
      from ${quoted(schema)}.${quoted(name)} t`);
    found.set(`${schema}.${name}`, `${row.n} rows, checksum ${row.checksum}`);
  }
  const sequences = await db.query("select schemaname || '.' || sequencename as name, coalesce(last_value::text, 'unused') as at from pg_sequences where schemaname in ('public', 'drizzle')");
  for (const row of sequences.rows) found.set(`sequence ${row.name}`, `at ${row.at}`);
  return found;
}

export function differences(source: Map<string, string>, restored: Map<string, string>) {
  return [...new Set([...source.keys(), ...restored.keys()])].sort().filter((name) => source.get(name) !== restored.get(name))
    .map((name) => ({ name, source: source.get(name) ?? "absent", restored: restored.get(name) ?? "absent" }));
}

/** A branch as the provider's branch list gives it. */
export type Branch = { name: string; created_at: string; parent_timestamp?: string; default?: boolean; primary?: boolean };
const DAY = 86_400_000;
export const BACKUP_DAYS = 30;

/**
 * Every branch other than the live ones is a copy of real data and goes within 30 days, counted from the moment its data shows
 * (docs/runbooks/database-backups.md): the earliest of the point it was taken from, the date in its name and the day it was made.
 * Defaults `live` to `["prod", "dev"]`; pass `"staging"` when `staging` is kept as a persistent branch.
 */
export function agedBranches(branches: Branch[], now: Date, live: readonly string[] = ["prod", "dev"]) {
  return branches.filter((branch) => !branch.default && !branch.primary && !live.includes(branch.name)).map((branch) => {
    const named = /(\d{4})(\d{2})(\d{2})(?!\d)/.exec(branch.name);
    const shows = Math.min(...[branch.created_at, branch.parent_timestamp, named && `${named[1]}-${named[2]}-${named[3]}T00:00:00Z`]
      .map((value) => value ? Date.parse(value) : NaN).filter((value) => !Number.isNaN(value)));
    // A branch with no readable date is reported as past due, never silently kept.
    const days = Number.isFinite(shows) ? Math.floor((now.getTime() - shows) / DAY) : null;
    return { name: branch.name, days, daysLeft: days === null ? 0 : BACKUP_DAYS - days };
  }).sort((a, b) => a.daysLeft - b.daysLeft);
}
