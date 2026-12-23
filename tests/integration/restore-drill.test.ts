import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { contents, differences } from "../../scripts/restore-drill";
import { testDatabase } from "../database";

// U01-11: a true copy compares as the same; one changed value, one lost row and one moved sequence are each named. Synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>, copy: Pool, name: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: false });
  await f.admin.query("insert into users (id, name, email) values ('drill-a', 'A', 'drill-a@example.invalid'), ('drill-b', 'B', 'drill-b@example.invalid')");
  const source = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  name = `harvest_test_drill_${randomBytes(6).toString("hex")}`;
  const server = new Pool({ connectionString: f.admin.options.connectionString!.replace(source, "postgres"), max: 1 });
  for (let attempt = 0; ; attempt++) {
    try { await server.query(`create database ${name} template ${source}`); break; }
    catch (error) {
      if ((error as { code?: string }).code !== "55006" || attempt > 30) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  await server.end();
  copy = new Pool({ connectionString: f.admin.options.connectionString!.replace(source, name), max: 1 });
}, 240_000);
afterAll(async () => {
  await copy?.end();
  if (name) await f.admin.query(`drop database ${name}`);
  await f?.close();
});

it("finds a true copy the same and names each thing that differs", async () => {
  const source = await contents(f.admin);
  expect(source.size).toBeGreaterThan(300);
  expect(differences(source, await contents(copy))).toEqual([]);
  await copy.query("update users set name = 'changed' where id = 'drill-a'");
  await copy.query("delete from drizzle.__drizzle_migrations where id = 1");
  await copy.query("select nextval('drizzle.__drizzle_migrations_id_seq')");
  expect(differences(source, await contents(copy)).map((difference) => difference.name))
    .toEqual(["drizzle.__drizzle_migrations", "public.users", "sequence drizzle.__drizzle_migrations_id_seq"]);
});
