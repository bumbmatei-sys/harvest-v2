import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestDatabaseTemplates, migrationCount, testDatabase } from "../database";

type DbSnapshot = {
  migrationCount: number;
  tables: Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>;
  policies: Array<{ tablename: string; policyname: string; cmd: string; permissive: string }>;
  ownerRoleAttrs: {
    rolsuper: boolean;
    rolbypassrls: boolean;
    rolcreaterole: boolean;
    rolcreatedb: boolean;
    rolcanlogin: boolean;
    rolinherit: boolean;
  };
  appTableGrants: string[];
  workerTableGrants: string[];
  appRoutineGrants: string[];
  workerRoutineGrants: string[];
};

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local test port available");
  const port = address.port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function snapshotDatabase(admin: Pool, migrationOwner: string): Promise<DbSnapshot> {
  const migrations = await admin.query<{ count: string }>("SELECT count(*)::text AS count FROM drizzle.__drizzle_migrations");
  const tables = await admin.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(`
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    ORDER BY c.relname
  `);
  const policies = await admin.query<{ tablename: string; policyname: string; cmd: string; permissive: string }>(`
    SELECT tablename, policyname, cmd, permissive
    FROM pg_policies
    WHERE schemaname = 'public'
    ORDER BY tablename, policyname
  `);
  const roleRes = await admin.query<{
    rolsuper: boolean;
    rolbypassrls: boolean;
    rolcreaterole: boolean;
    rolcreatedb: boolean;
    rolcanlogin: boolean;
    rolinherit: boolean;
  }>(
    "SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin, rolinherit FROM pg_roles WHERE rolname = $1",
    [migrationOwner],
  );
  const tableGrants = async (role: string) => {
    const res = await admin.query<{ grant_key: string }>(`
      SELECT table_schema || '.' || table_name || ':' || privilege_type AS grant_key
      FROM information_schema.role_table_grants
      WHERE grantee = $1 AND table_schema = 'public'
      ORDER BY grant_key
    `, [role]);
    return res.rows.map((r) => r.grant_key);
  };
  const routineGrants = async (role: string) => {
    const res = await admin.query<{ grant_key: string }>(`
      SELECT routine_schema || '.' || routine_name || ':' || privilege_type AS grant_key
      FROM information_schema.role_routine_grants
      WHERE grantee = $1 AND routine_schema = 'public'
      ORDER BY grant_key
    `, [role]);
    return res.rows.map((r) => r.grant_key);
  };
  return {
    migrationCount: Number(migrations.rows[0].count),
    tables: tables.rows,
    policies: policies.rows,
    ownerRoleAttrs: roleRes.rows[0],
    appTableGrants: await tableGrants("harvest_app"),
    workerTableGrants: await tableGrants("harvest_worker"),
    appRoutineGrants: await routineGrants("harvest_app"),
    workerRoutineGrants: await routineGrants("harvest_worker"),
  };
}

describe("template database equivalence and cleanup", () => {
  let embedded: EmbeddedPostgres;
  let root: Pool;
  let serverDir: string;
  let serverURL: string;
  let originalTestDbUrl: string | undefined;
  let originalNoTemplate: string | undefined;

  beforeAll(async () => {
    originalTestDbUrl = process.env.TEST_DATABASE_URL;
    originalNoTemplate = process.env.HARVEST_TEST_NO_TEMPLATE;
    serverDir = await mkdtemp(join(tmpdir(), "harvest-tmpl-eq-"));
    const port = await freePort();
    const password = randomBytes(16).toString("hex");
    embedded = new EmbeddedPostgres({
      databaseDir: join(serverDir, "data"),
      port,
      user: "postgres",
      password,
      persistent: false,
      autoRehydrateSymlinks: true,
      onLog: () => {},
      onError: () => {},
    });
    await embedded.initialise();
    await embedded.start();
    const postgresURL = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
    root = new Pool({ connectionString: postgresURL, max: 1 });
    await root.query("CREATE DATABASE harvest_test_template_eq");
    serverURL = `postgresql://postgres:${password}@127.0.0.1:${port}/harvest_test_template_eq`;
    process.env.TEST_DATABASE_URL = serverURL;
    delete process.env.HARVEST_TEST_NO_TEMPLATE;
  }, 60_000);

  afterAll(async () => {
    await cleanupTestDatabaseTemplates(serverURL);
    if (originalTestDbUrl === undefined) delete process.env.TEST_DATABASE_URL;
    else process.env.TEST_DATABASE_URL = originalTestDbUrl;
    if (originalNoTemplate === undefined) delete process.env.HARVEST_TEST_NO_TEMPLATE;
    else process.env.HARVEST_TEST_NO_TEMPLATE = originalNoTemplate;
    await root?.end();
    await embedded?.stop();
    if (serverDir) await rm(serverDir, { recursive: true, force: true });
  }, 60_000);

  it("produces an equivalent schema, RLS, policies, restricted owner, and grants vs full replay", async () => {
    // 1. Fresh full replay (opt-out)
    process.env.HARVEST_TEST_NO_TEMPLATE = "1";
    const fresh = await testDatabase();
    let freshSnap: DbSnapshot;
    const freshOwner = fresh.migrationOwner!;
    try {
      expect(freshOwner).toBeTruthy();
      freshSnap = await snapshotDatabase(fresh.admin, freshOwner);
    } finally {
      await fresh.close();
    }

    // 2. Template-cloned DB (1st call builds template + clones; 2nd call reuses template)
    delete process.env.HARVEST_TEST_NO_TEMPLATE;
    const cloneA = await testDatabase();
    let cloneASnap: DbSnapshot;
    const cloneAOwner = cloneA.migrationOwner!;
    try {
      expect(cloneAOwner).toBeTruthy();
      expect(cloneAOwner).not.toBe(freshOwner);
      cloneASnap = await snapshotDatabase(cloneA.admin, cloneAOwner);
      const templates = await root.query<{ datname: string; datistemplate: boolean }>(
        "SELECT datname, datistemplate FROM pg_database WHERE datname LIKE $1",
        [`harvest_template_${process.pid}_%`],
      );
      expect(templates.rows).toHaveLength(1);
      expect(templates.rows[0].datistemplate).toBe(true);
    } finally {
      await cloneA.close();
    }

    // Verify exact equivalence
    expect(cloneASnap.migrationCount).toBe(migrationCount);
    expect(cloneASnap).toEqual(freshSnap);
    expect(cloneASnap.ownerRoleAttrs).toEqual({
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolcanlogin: false,
      rolinherit: false,
    });

    // 3. Second clone reuses the same template DB & restricted owner role
    const cloneB = await testDatabase();
    try {
      expect(cloneB.migrationOwner).toBe(cloneAOwner);
      const templates = await root.query<{ datname: string }>(
        "SELECT datname FROM pg_database WHERE datname LIKE $1",
        [`harvest_template_${process.pid}_%`],
      );
      expect(templates.rows).toHaveLength(1);
    } finally {
      await cloneB.close();
    }

    // 4. Fallback: superuser mode skips template and returns null
    const useRestrictedOwner = false;
    const superFixture = await testDatabase({ migrationOwner: useRestrictedOwner });
    try {
      expect(superFixture.migrationOwner).toBeNull();
    } finally {
      await superFixture.close();
    }

    // 5. Fallback: before*Migration hook skips template and creates its own owner role
    let hookRan = false;
    const hookFixture = await testDatabase({
      beforeDueDateMigration: async () => { hookRan = true; },
    });
    try {
      expect(hookRan).toBe(true);
      expect(hookFixture.migrationOwner).toBeTruthy();
      expect(hookFixture.migrationOwner).not.toBe(cloneAOwner);
    } finally {
      await hookFixture.close();
    }

    // 6. Cleanup removes the template DB and its restricted owner role
    await cleanupTestDatabaseTemplates(serverURL);
    const remainingTemplates = await root.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE datname LIKE $1",
      [`harvest_template_${process.pid}_%`],
    );
    expect(remainingTemplates.rows).toHaveLength(0);
    const remainingRole = await root.query<{ rolname: string }>(
      "SELECT rolname FROM pg_roles WHERE rolname = $1",
      [cloneAOwner],
    );
    expect(remainingRole.rows).toHaveLength(0);
  }, 180_000);
});
