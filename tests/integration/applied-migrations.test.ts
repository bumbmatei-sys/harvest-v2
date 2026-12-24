import { afterAll, beforeAll, expect, it } from "vitest";
import { compareMigrations, matches, statementTimeouts } from "../../scripts/applied-migrations";
import { migrationCount, testDatabase } from "../database";

// U01-02: the check must say "same" for a freshly migrated database and name what differs otherwise.
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { f = await testDatabase();
  // The restricted migration owner cannot set the timeouts (0114 says so); an admin does it, as here.
  const database = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  for (const [role, timeout] of Object.entries(statementTimeouts)) await f.admin.query(`alter role ${role} in database ${database} set statement_timeout = '${timeout}'`);
}, 240_000);
afterAll(async () => { await f?.close(); });

it("finds a freshly migrated database the same as the repository", async () => {
  const report = await compareMigrations(f.admin);
  expect(report).toMatchObject({ repo: migrationCount, applied: migrationCount, pending: [], skipped: [], unknown: [] });
  expect(report.lastApplied).toBe(report.lastInRepo);
  expect(matches(report)).toBe(true);
});

it("tells a migration still to run from one that will never run, and names a stranger", async () => {
  const { rows } = await f.admin.query("select id, hash, created_at from drizzle.__drizzle_migrations order by created_at");
  const early = rows[10], latest = rows[rows.length - 1];
  await f.admin.query("delete from drizzle.__drizzle_migrations where id = any ($1)", [[early.id, latest.id]]);
  await f.admin.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('not-in-this-checkout', $1)", [rows[rows.length - 3].created_at]);
  const report = await compareMigrations(f.admin);
  expect(report.skipped).toHaveLength(1);
  expect(report.pending).toHaveLength(1);
  expect(report.unknown).toEqual([Number(rows[rows.length - 3].created_at)]);
  expect(matches(report)).toBe(false);
});

it("reports a statement timeout that was never set", async () => {
  const database = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  await f.admin.query(`alter role harvest_app in database ${database} reset statement_timeout`);
  const report = await compareMigrations(f.admin);
  expect(report.timeouts).toEqual([{ role: "harvest_app", expected: "20s", actual: null }, { role: "harvest_worker", expected: "60s", actual: "60s" }]);
});
