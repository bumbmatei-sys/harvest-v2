// Database checks for the U01 rehearsal and drill, run with the privileged test connection so row-level security cannot hide anything.
type Admin = { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

export async function baseTables(admin: Admin): Promise<string[]> {
  const { rows } = await admin.query(`select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'drizzle') order by 1`);
  return rows.map((row) => String(row.t));
}

/** Every table that holds any of these strings in readable form, as "table: needle". */
export async function databaseText(admin: Admin, needles: string[]): Promise<string[]> {
  const hits: string[] = [];
  for (const table of await baseTables(admin)) {
    for (const needle of needles) {
      const { rows: [row] } = await admin.query(`select count(*)::int as n from ${table} x where strpos(lower(x::text), lower($1)) > 0`, [needle]);
      if (Number(row.n) > 0) hits.push(`${table}: ${needle} (${row.n})`);
    }
  }
  return hits;
}

/** A content checksum per table ("rows:md5"), independent of physical order. Keys are table names without the public schema. */
export async function snapshot(admin: Admin, skip: string[] = []): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const table of await baseTables(admin)) {
    const name = table.replace(/^public\./, "");
    if (skip.includes(name)) continue;
    const { rows: [row] } = await admin.query(`select count(*)::int as n, coalesce(md5(string_agg(md5(x::text), '' order by md5(x::text))), '-') as h from ${table} x`);
    result[name] = `${row.n}:${row.h}`;
  }
  return result;
}
