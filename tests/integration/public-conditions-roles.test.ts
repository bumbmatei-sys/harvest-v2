import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Client } from "pg";
import { expect, it } from "vitest";

// A new database has no worker role until someone makes one. It must end with the same functions as one that had it when it was migrated.
it("a database migrated without the worker role has the same functions as one migrated with it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "harvest-roles-")), server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = (server.address() as { port: number }).port; await new Promise<void>((resolve) => server.close(() => resolve()));
  const password = randomBytes(24).toString("hex");
  const pg = new EmbeddedPostgres({ databaseDir: join(dir, "data"), port, user: "postgres", password, persistent: false, autoRehydrateSymlinks: true, onLog: () => {}, onError: () => {} });
  const clients: Client[] = [];
  const open = async (database: string) => { const client = pg.getPgClient(database, "127.0.0.1"); await client.connect(); clients.push(client); return client; };
  try {
    await pg.initialise(); await pg.start();
    const root = await open("postgres");
    await root.query("create role harvest_app nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls");
    const functions = async (database: string) => {
      await root.query(`create database ${database}`);
      const client = await open(database);
      await migrate(drizzle(client), { migrationsFolder: "drizzle" });
      return (await client.query<{ name: string; def: string }>("select p.oid::regprocedure::text as name, pg_get_functiondef(p.oid) as def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.probin is null order by 1")).rows;
    };
    const without = await functions("harvest_test_without_worker");
    expect((await root.query("select 1 from pg_roles where rolname = 'harvest_worker'")).rowCount).toBe(0);
    await root.query("create role harvest_worker nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls");
    const withRole = await functions("harvest_test_with_worker");
    expect(without.length).toBeGreaterThan(500);
    expect(without.filter((item, index) => item.def !== withRole[index]?.def).map((item) => item.name)).toEqual([]);
    expect(without).toHaveLength(withRole.length);
  } finally {
    for (const client of clients) await client.end().catch(() => {});
    await pg.stop().catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
}, 600_000);
