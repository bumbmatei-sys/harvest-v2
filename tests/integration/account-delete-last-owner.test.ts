import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
import { changeMemberAccess, leaveMinistry } from "../../src/server/access";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace } from "../../src/server/workspaces";
import { ownershipTransfer } from "../../src/server/ownership-transfer";

vi.mock("server-only", () => ({}));
// Last-owner protection under concurrency (U01-01). Migrations run as a non-superuser owner, as on staging and production, so definer row locks
// are subject to FORCE RLS. A third session holds the ministry's ownership lock, so "waits" does not depend on timing.
let f: Awaited<ReturnType<typeof testDatabase>>;
const pools: Pool[] = [];
beforeAll(async () => { f = await testDatabase({ migrationOwner: true }); }, 120_000);
afterAll(async () => { await Promise.all(pools.map((pool) => pool.end())); await f?.close(); });

const connection = () => {
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  pools.push(pool);
  return drizzle(pool, { schema });
};
let ministries = 0;
async function twoOwners() {
  const n = ++ministries, x = `last-${n}-x`, y = `last-${n}-y`;
  for (const id of [x, y]) await f.admin.query("insert into users(id,name,email,email_verified) values ($1,$1,$2,true)", [id, `${id}@example.invalid`]);
  const tenant = (await createWorkspace(f.db, x, `Two Owner Ministry ${n}`, "church")).tenantId;
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'owner')", [tenant, y]);
  return { tenant, x, y };
}
const remove = (user: string) => deleteMyAccount(connection(), user, new Date(), { confirm: "DELETE" }, null);
const owners = async (tenant: string) => (await f.admin.query("select user_id from workspace_members where tenant_id = $1 and role_id = 'owner'", [tenant])).rows.length;
const failure = (result: PromiseSettledResult<unknown>) => {
  let error = result.status === "rejected" ? result.reason as { code?: string; cause?: unknown } | undefined : undefined;
  while (error?.cause) error = error.cause as { code?: string; cause?: unknown };
  return error?.code ?? "";
};
const code = (result: PromiseSettledResult<unknown>) => result.status === "fulfilled" ? 200 : (result.reason as { status?: number }).status;

it.each([
  ["both delete their accounts", (p: { x: string; y: string }) => [remove(p.x), remove(p.y)]],
  ["both leave", (p: { tenant: string; x: string; y: string }) => [leaveMinistry(connection(), p.x, p.tenant), leaveMinistry(connection(), p.y, p.tenant)]],
  ["one leaves while the other deletes", (p: { tenant: string; x: string; y: string }) => [leaveMinistry(connection(), p.x, p.tenant), remove(p.y)]],
  ["they demote each other", (p: { tenant: string; x: string; y: string }) => [
    changeMemberAccess(connection(), p.x, p.tenant, { userId: p.y, role: "member" }), changeMemberAccess(connection(), p.y, p.tenant, { userId: p.x, role: "member" })]],
] as const)("when two owners act at once (%s), both wait their turn and exactly one succeeds", async (_name, act) => {
  const pair = await twoOwners();
  const holder = new Pool({ connectionString: f.appURL, max: 1 });
  pools.push(holder);
  const held = await holder.connect();
  let results: Promise<PromiseSettledResult<unknown>[]>;
  try {
    await held.query("begin");
    await held.query("select pg_advisory_xact_lock(hashtextextended('workspace-owners:' || $1, 0))", [pair.tenant]);
    results = Promise.allSettled(act(pair));
    const early = await Promise.race([results.then(() => "finished"), new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 1_500))]);
    expect(early).toBe("waiting");
  } finally {
    await held.query("commit");
    held.release();
  }
  const statuses = (await results).map(code);
  expect(statuses.filter((status) => status === 200)).toHaveLength(1);
  // The other gets an ordinary refusal (last owner, or no longer a member or an owner), never a database error.
  expect([403, 404, 409]).toContain(statuses.find((status) => status !== 200));
  expect(await owners(pair.tenant)).toBe(1);
});

// The other owner paths hold the ministry lock and then write rows that point at the deleting person's users row. Account deletion must take the
// ministry lock before that row, or the two wait for each other (40P01). Repeated, because which one arrives first is not fixed.
it("accepting an ownership offer while the sender deletes their account never deadlocks", async () => {
  for (let round = 0; round < 10; round++) {
    const pair = await twoOwners(), heir = `${pair.x}-heir`;
    await f.admin.query("insert into users(id,name,email,email_verified) values ($1,$1,$2,true)", [heir, `${heir}@example.invalid`]);
    await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin')", [pair.tenant, heir]);
    const offer = await ownershipTransfer(connection(), pair.x, pair.tenant, { action: "offer", recipientUserId: heir });
    const results = await Promise.allSettled([ownershipTransfer(connection(), heir, pair.tenant, { action: "accept", offerId: offer.id! }), remove(pair.x)]);
    expect(results.map(failure), `round ${round}`).not.toContain("40P01");
    expect(await owners(pair.tenant)).toBeGreaterThanOrEqual(1);
  }
});

it("leaving a ministry while deleting the same account never deadlocks", async () => {
  for (let round = 0; round < 10; round++) {
    const pair = await twoOwners();
    const results = await Promise.allSettled([leaveMinistry(connection(), pair.x, pair.tenant), remove(pair.x)]);
    expect(results.map(failure), `round ${round}`).not.toContain("40P01");
    expect(results[1].status).toBe("fulfilled");
    expect(await owners(pair.tenant)).toBe(1);
  }
});
