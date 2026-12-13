// Phase 8 speed: the access check costs fewer round trips and a request may use a few connections, without weakening either guarantee.
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { testDatabase } from "../database";
import * as schema from "../../src/db/schema";
import { users } from "../../src/db/schema";
import { MAX_REQUEST_CONNECTIONS, withDb, type DatabaseEnvironment } from "../../src/db/request";
import { createWorkspace } from "../../src/server/workspaces";
import { withTenant } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let ministry: string, other: string;
beforeAll(async () => {
  fixture = await testDatabase();
  await fixture.db.insert(users).values(["s-owner", "s-viewer", "s-collab", "s-outsider", "s-other-owner"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  ministry = (await createWorkspace(fixture.db, "s-owner", "Speed ministry", "church")).tenantId;
  other = (await createWorkspace(fixture.db, "s-other-owner", "Other ministry", "church")).tenantId;
  await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,'s-viewer','viewer'),($1,'s-collab','collaborator')", [ministry]);
  await fixture.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,'s-collab','crm','view','s-owner')", [ministry]);
}, 120_000);
afterAll(async () => { await fixture?.close(); });

/** A database whose every statement is recorded, on one pooled connection like the app's own pool. */
function recorded() {
  const pool = new Pool({ connectionString: fixture.appURL, max: 1 });
  const statements: string[] = [];
  pool.on("connect", (client: PoolClient) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    (client as unknown as { query: (...args: unknown[]) => unknown }).query = (...args: unknown[]) => {
      const text = typeof args[0] === "string" ? args[0] : (args[0] as { text?: string })?.text ?? "";
      statements.push(text.replace(/\s+/g, " ").trim());
      return query(...args);
    };
  });
  return { db: drizzle(pool, { schema }), pool, statements };
}

describe("withTenant: one locked membership read proves access", () => {
  it("enters a member's ministry in two statements around the work, with both settings applied", async () => {
    const { db, pool, statements } = recorded();
    try {
      const seen = await withTenant(db, "s-owner", ministry, "contacts:read", async (tx, tenantId, role, access) => {
        const { rows: [context] } = await tx.execute<{ user_id: string; tenant_id: string }>(sql`select current_setting('app.user_id', true) as user_id, current_setting('app.tenant_id', true) as tenant_id`);
        return { tenantId, role, access, context };
      });
      expect(seen).toEqual({ tenantId: ministry, role: "owner", access: "owner", context: { user_id: "s-owner", tenant_id: ministry } });
      // begin, both settings in one statement, the locked membership read, the work, commit.
      expect(statements).toHaveLength(5);
      expect(statements[0]).toMatch(/^begin/i);
      expect(statements[1]).toMatch(/set_config\('app\.user_id'.*set_config\('app\.tenant_id'/);
      expect(statements[2]).toMatch(/from "workspace_members".*for share/);
      expect(statements[4]).toMatch(/^commit/i);
      // SET LOCAL: nothing survives the transaction on the reused connection.
      const { rows: [after] } = await db.execute<{ user_id: string | null; tenant_id: string | null }>(sql`select nullif(current_setting('app.user_id', true), '') as user_id, nullif(current_setting('app.tenant_id', true), '') as tenant_id`);
      expect(after).toEqual({ user_id: null, tenant_id: null });
    } finally { await pool.end(); }
  });

  it("sets the ministry id as the database stores it, even when the address has it in capitals", async () => {
    const setting = await withTenant(fixture.db, "s-owner", ministry.toUpperCase(), "workspace:read", async (tx, tenantId) => {
      const { rows: [row] } = await tx.execute<{ tenant_id: string; same: boolean }>(sql`select current_setting('app.tenant_id', true) as tenant_id, ${ministry}::uuid::text = current_setting('app.tenant_id', true) as same`);
      return { tenantId, ...row };
    });
    expect(setting).toEqual({ tenantId: ministry, tenant_id: ministry, same: true });
  });

  it("refuses people who are not members, another ministry's id and ids that are not ministry ids, before any work", async () => {
    const { db, pool, statements } = recorded();
    try {
      const work = vi.fn(async () => "ran");
      for (const [user, hint] of [["s-outsider", ministry], ["s-owner", other], ["s-other-owner", ministry]] as const) {
        await expect(withTenant(db, user, hint, "workspace:read", work)).rejects.toMatchObject({ status: 403 });
      }
      statements.length = 0;
      for (const hint of ["not-a-ministry", `${ministry}'; select 1; --`, ""]) {
        await expect(withTenant(db, "s-owner", hint, "workspace:read", work)).rejects.toMatchObject({ status: 403 });
      }
      await expect(withTenant(db, "", ministry, "workspace:read", work)).rejects.toMatchObject({ status: 401 });
      expect(statements).toEqual([]);
      expect(work).not.toHaveBeenCalled();
      // A refused check rolls back: the settings made before it do not linger on the connection.
      const { rows: [after] } = await db.execute<{ tenant_id: string | null }>(sql`select nullif(current_setting('app.tenant_id', true), '') as tenant_id`);
      expect(after.tenant_id).toBeNull();
    } finally { await pool.end(); }
  });

  it("still applies roles, collaborator grants and row-level security", async () => {
    const run = async (tx: Parameters<Parameters<typeof withTenant>[4]>[0], tenantId: string, role: string, access: string) => ({ tenantId, role, access,
      ministries: (await tx.execute<{ tenant_id: string }>(sql`select tenant_id from workspaces`)).rows.map((row) => row.tenant_id) });
    await expect(withTenant(fixture.db, "s-viewer", ministry, "contacts:write", run)).rejects.toMatchObject({ status: 403 });
    expect(await withTenant(fixture.db, "s-viewer", ministry, "workspace:read", run)).toEqual({ tenantId: ministry, role: "viewer", access: "viewer", ministries: [ministry] });
    expect(await withTenant(fixture.db, "s-collab", ministry, "contacts:read", run)).toEqual({ tenantId: ministry, role: "viewer", access: "collaborator;crm=view", ministries: [ministry] });
    await expect(withTenant(fixture.db, "s-collab", ministry, "contacts:write", run)).rejects.toMatchObject({ status: 403 });
    // Revoking a grant takes effect on the next transaction.
    await fixture.admin.query("delete from workspace_member_access where tenant_id=$1 and user_id='s-collab'", [ministry]);
    await expect(withTenant(fixture.db, "s-collab", ministry, "contacts:read", run)).rejects.toMatchObject({ status: 403 });
    await fixture.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,'s-collab','crm','view','s-owner')", [ministry]);
  });

  it("holds the membership row so a removal waits for the open transaction", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let entered!: () => void;
    const inside = new Promise<void>((resolve) => { entered = resolve; });
    const open = withTenant(fixture.db, "s-viewer", ministry, "workspace:read", async () => { entered(); await held; return "done"; });
    await inside;
    const removal = fixture.admin.query("delete from workspace_members where tenant_id=$1 and user_id='s-viewer'", [ministry]);
    const raced = await Promise.race([removal.then(() => "removed"), new Promise((resolve) => setTimeout(() => resolve("waiting"), 300))]);
    expect(raced).toBe("waiting");
    release();
    expect(await open).toBe("done");
    await removal;
    await expect(withTenant(fixture.db, "s-viewer", ministry, "workspace:read", async () => "x")).rejects.toMatchObject({ status: 403 });
    await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,'s-viewer','viewer')", [ministry]);
  });
});

describe.each(["node", "workers"] as const)("%s requests with several connections", (runtime) => {
  let pool: Pool | undefined;
  let env: DatabaseEnvironment;
  // Tagged, so the count below sees only this block's connections (the fixture keeps its own open).
  const tag = `speed_${runtime}`;
  beforeAll(() => {
    const url = new URL(fixture.appURL);
    url.searchParams.set("application_name", tag);
    if (runtime === "node") { pool = new Pool({ connectionString: url.href, max: 4 }); env = { runtime, role: "app", pool }; }
    else env = { runtime, role: "app", APP_HYPERDRIVE: { connectionString: url.href } };
  });
  afterAll(async () => { await pool?.end(); });
  const pid = sql`select pg_backend_pid() as pid, pg_sleep(0.15)`;
  const open = async () => runtime === "node" ? pool!.totalCount - pool!.idleCount
    : (await fixture.admin.query("select count(*)::int as count from pg_stat_activity where datname = current_database() and application_name = $1", [tag])).rows[0].count;

  it("runs work started together on up to the limit of connections, checks each one, and closes them all", async () => {
    const pids = await withDb(env, async (db) => {
      const rows = await Promise.all(Array.from({ length: 5 }, () => db.transaction(async (tx) => (await tx.execute<{ pid: number }>(pid)).rows[0].pid)));
      return rows;
    }, { connections: MAX_REQUEST_CONNECTIONS });
    expect(new Set(pids).size).toBe(MAX_REQUEST_CONNECTIONS);
    await expect.poll(open, { timeout: 3_000 }).toBe(0);
  });

  it("keeps one connection, in order, by default", async () => {
    const order: number[] = [];
    const pids = await withDb(env, (db) => Promise.all([0, 1, 2].map(async (index) => {
      const row = (await db.execute<{ pid: number }>(pid)).rows[0].pid;
      order.push(index);
      return row;
    })));
    expect(new Set(pids).size).toBe(1);
    expect(order).toEqual([0, 1, 2]);
  });

  it("opens no extra connection for work that runs one step at a time", async () => {
    const pids = await withDb(env, async (db) => {
      const seen: number[] = [];
      for (let index = 0; index < 3; index++) seen.push((await db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0].pid);
      return seen;
    }, { connections: MAX_REQUEST_CONNECTIONS });
    expect(new Set(pids).size).toBe(1);
  });

  it("refuses the raw connection handle and bad limits when several connections are allowed", async () => {
    await expect(withDb(env, (_db, connection) => connection.query("select 1"), { connections: 2 })).rejects.toThrow("DATABASE_RAW_CONNECTION_UNAVAILABLE");
    for (const connections of [0, MAX_REQUEST_CONNECTIONS + 1, 1.5]) await expect(withDb(env, async () => 1, { connections })).rejects.toThrow("DATABASE_CONNECTIONS_INVALID");
    await expect.poll(open, { timeout: 3_000 }).toBe(0);
  });

  it("refuses an extra connection whose principal fails, and fails the request", async () => {
    const name = (await fixture.admin.query<{ name: string }>("select current_database() as name")).rows[0].name;
    // The database-name check runs on every connection, so a request whose binding names another database never gets one.
    const use = vi.fn(async () => 1);
    await expect(withDb({ ...env, database: `${name}_other` }, use, { connections: 2 })).rejects.toThrow("DATABASE_PRINCIPAL_INVALID");
    expect(use).not.toHaveBeenCalled();
    await expect.poll(open, { timeout: 3_000 }).toBe(0);
  });

  it("fails the whole request when an extra connection logs in as the wrong principal", async () => {
    if (runtime !== "node") return; // A Hyperdrive binding has one login, so only a pool can hand out a mismatched second connection.
    const app = new Pool({ connectionString: fixture.appURL, max: 2 }), worker = new Pool({ connectionString: fixture.workerURL, max: 1 });
    try {
      let handed = 0;
      const mixed = { connect: () => (handed++ === 0 ? app : worker).connect() } as unknown as Pool;
      const seen: number[] = [];
      await expect(withDb({ runtime: "node", role: "app", pool: mixed }, async (db) => {
        await Promise.allSettled([0, 1].map(async (index) => { await db.execute(sql`select pg_sleep(0.1)`); seen.push(index); }));
        return "finished";
      }, { connections: 2 })).rejects.toThrow("DATABASE_PRINCIPAL_INVALID");
      // The work queued for the refused connection never ran; the failure ends the request.
      expect(seen).not.toContain(1);
      expect(handed).toBe(2);
      await expect.poll(() => app.totalCount - app.idleCount + worker.totalCount - worker.idleCount, { timeout: 3_000 }).toBe(0);
    } finally { await Promise.all([app.end(), worker.end()]); }
  });

  it("ends work still waiting for a connection when the request is cancelled, and closes everything", async () => {
    const controller = new AbortController();
    const started = withDb(env, async (db) => {
      const work = Promise.allSettled(Array.from({ length: 4 }, () => db.execute(sql`select pg_sleep(0.3)`)));
      setTimeout(() => controller.abort(new Error("client_went_away")), 50);
      await work;
      return "finished";
    }, { connections: 2, signal: controller.signal });
    await expect(started).rejects.toThrow("client_went_away");
    await expect.poll(open, { timeout: 3_000 }).toBe(0);
  });
});
