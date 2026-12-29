// Run by a person, with the staging owner's connection string in STAGING_OWNER_DATABASE_URL (never committed, never printed):
//   npx tsx scripts/staging-migrate.ts             look only; changes nothing
//   npx tsx scripts/staging-migrate.ts --rehearse  runs every pending migration and rolls it all back
//   npx tsx scripts/staging-migrate.ts --apply     runs them and keeps them (make the restore branch first)
// Optional baseline override for incremental batches past 0256 (both required together):
//   --expected-rows=<int> --expected-last-when=<int>
// Steps and recovery: docs/setup/production-migrations.md, "Staging from 0256".
import { neon } from "@neondatabase/serverless";
import { Stop, checkAddress, look, migrationsFrom, pendingAfter, resolveTarget, run, verify, type Execute } from "./lib/staging-migrate";

const address = process.env.STAGING_OWNER_DATABASE_URL;
/** Nothing printed may carry the connection string or its password. */
function safe(text: string) {
  let out = address ? text.split(address).join("[address]") : text;
  try { const password = new URL(address ?? "").password; if (password) out = out.split(password).join("[password]").split(decodeURIComponent(password)).join("[password]"); } catch { /* not an address */ }
  return out;
}
const say = (text: string) => console.info(safe(text));

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply"), rehearse = args.includes("--rehearse");
  if (apply && rehearse) throw new Stop("Use --apply or --rehearse, not both.");
  const target = resolveTarget(args);
  checkAddress(address, target);
  const sql = neon(address!);
  const execute: Execute = (queries, options) => sql.transaction(queries.map((query) => sql.query(query.sql, query.params ?? [])),
    { readOnly: options.readOnly, fetchOptions: { signal: AbortSignal.timeout(12 * 60_000) } }) as ReturnType<Execute>;
  const migrations = migrationsFrom("drizzle"), pending = pendingAfter(migrations, target);

  const { seen, state, wrong } = await look(execute, target);
  say(`Database ${seen.database} as ${seen.who}, PostgreSQL ${seen.version}, branch ${seen.branch ?? "not reported"}, collation ${seen.collation}, ${seen.encoding}.`);
  say(`Recorded migrations: ${state.rows}, newest ${state.last}. To apply: ${pending.length} (${pending.reduce((sum, migration) => sum + migration.statements.length, 0)} statements).`);
  if (state.rows === migrations.length) { say("Everything in this checkout is already applied."); }
  else if (wrong.length) throw new Stop(`Stopped, nothing changed:\n- ${wrong.join("\n- ")}`);
  else if (!apply && !rehearse) { say("Everything the run needs is in place. Nothing was changed."); return; }
  else {
    const started = Date.now();
    let counts;
    try { counts = await run(execute, pending, target, { rehearse }); }
    catch (error) {
      const code = (error as { code?: string }).code;
      // A database error rolled the one transaction back. Anything else may have lost only the answer.
      throw new Stop(code ? `The run failed and nothing was kept (${code}): ${(error as Error).message}`
        : `No answer came back (${(error as Error).message}). Run the look again: ${target.rows} rows means nothing changed, ${migrations.length} means it was applied.`);
    }
    say(`${rehearse ? "Rehearsed and rolled back" : "Applied"} in ${Math.round((Date.now() - started) / 1000)} s.`);
    say("Rows per table (before -> after):");
    for (const row of counts) if (row.before || row.after) say(`  ${row.table}: ${row.before ?? "new"} -> ${row.after ?? "removed"}${row.before !== null && (row.after ?? 0) < row.before ? "   <-- FEWER ROWS" : ""}`);
    say(`  (${counts.filter((row) => !row.before && !row.after).length} empty tables not listed)`);
    if (rehearse) return;
  }
  const after = await verify(execute, migrations);
  say(`Recorded migrations: ${after.state.rows}, newest ${after.state.last}.`);
  say(`Function owners: ${after.owners.map((row) => `${row.owner} ${row.functions}`).join(", ")}.`);
  say(`Tables without forced row security and no ministry column: ${after.unforced.join(", ") || "none"}.`);
  const problems = [
    ...(after.complete ? [] : [`The journal should hold ${migrations.length} rows.`]),
    ...after.owners.filter((row) => row.owner !== target.owner).map((row) => `${row.functions} functions belong to ${row.owner}.`),
    ...(after.unprotected.length ? [`Ministry tables without forced row security: ${after.unprotected.join(", ")}.`] : []),
  ];
  if (problems.length) throw new Stop(`Applied, but the check found:\n- ${problems.join("\n- ")}`);
  say("Checks passed.");
}

main().catch((error: unknown) => {
  console.error(safe(error instanceof Stop ? error.message : `Stopped: ${error instanceof Error ? error.message : "unknown error"}`));
  process.exitCode = 1;
});
