import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { planLimit, meterIds } from "../../src/lib/plan-catalog";
import { createUpload } from "../../src/server/files/service";
import { ownershipTransfer } from "../../src/server/ownership-transfer";
import { checkCapacity, getMinistryUsage, requireFeature } from "../../src/server/plans";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

// A ministry whose current owner is on the staff list as owner has no plan limits (0452). Made-up people only.
let f: Awaited<ReturnType<typeof testDatabase>>, held: string, plain: string;
const boss = "ex-owner", helper = "ex-helper", admin = "ex-admin", ordinary = "ex-ordinary", heir = "ex-heir", second = "ex-second";
const storage = { presignUpload: async (key: string) => ({ url: key, method: "PUT" as const, headers: {} }) } as unknown as StorageAdapter;
const mail = (id: string) => `${id}@example.invalid`;
const grant = (user: string, role: string) => f.admin.query("select public.platform_staff_grant($1, $2, 'ops@harvest')", [user, role]);
const revoke = (user: string) => f.admin.query("select public.platform_staff_revoke($1, 'ops@harvest')", [user]);
const usage = (user: string, tenant: string) => getMinistryUsage(f.db, user, tenant);
const more = (user: string, tenant: string) => withTenant(f.db, user, tenant, "workspace:read", (tx, id) => checkCapacity(tx, id, "contacts", 1_000));

beforeAll(async () => {
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([boss, helper, admin, ordinary, heir, second].map((id) => ({ id, name: id, email: mail(id), emailVerified: true })));
  held = (await createWorkspace(f.db, boss, "Held ministry")).tenantId;
  plain = (await createWorkspace(f.db, ordinary, "Plain ministry")).tenantId;
  await grant(boss, "owner");
  // The staff list always keeps one owner, so lowering the first needs a second.
  await grant(second, "owner");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("lifts every plan limit for the staff owner's own ministry, and says only that there are none", async () => {
  const seen = await usage(boss, held);
  expect(seen.override).toBe("all_features");
  for (const meter of meterIds) expect(seen.meters[meter].limit).toBe("unlimited");
  await expect(more(boss, held)).resolves.toMatchObject({ limit: "unlimited" });
  await expect(withTenant(f.db, boss, held, "workspace:read", (tx, id) => requireFeature(tx, id, "multiCampus"))).resolves.toBeUndefined();
  expect(JSON.stringify(seen)).not.toMatch(/staff|owner|exempt/i);
});

it("gives it to nobody else: an ordinary ministry, a ministry where the staff owner only helps, staff admins and helpers", async () => {
  expect((await usage(ordinary, plain)).meters.contacts.limit).toBe(planLimit("free", "contacts"));
  await putMember(f.db, ordinary, plain, mail(boss), "member");
  expect((await usage(ordinary, plain)).override).toBeNull();
  await f.admin.query("update workspace_members set role_id = 'admin' where tenant_id = $1 and user_id = $2", [plain, boss]);
  expect((await usage(ordinary, plain)).override).toBeNull();
  for (const [who, role] of [[helper, "helper"], [admin, "admin"]] as const) {
    await grant(who, role);
    const own = (await createWorkspace(f.db, who, `Ministry of ${role}`)).tenantId;
    expect((await usage(who, own)).override).toBeNull();
    await expect(more(who, own)).rejects.toMatchObject({ status: 403 });
  }
});

it("answers only for the ministry already verified, to the app, and nothing more to anyone", async () => {
  const ask = (tenant: string) => withTenant(f.db, ordinary, plain, "workspace:read", async (tx) =>
    (await tx.execute<{ v: boolean }>(sql`select public.ministry_plan_exempt(${tenant}::uuid) as v`)).rows[0].v);
  expect([await ask(held), await ask(plain)]).toEqual([false, false]);
  await expect(f.pool.query("select public.ministry_plan_exempt_of($1)", [held])).rejects.toMatchObject({ code: "42501" });
  await expect(f.pool.query("insert into platform_staff (user_id, role, granted_by) values ($1, 'owner', 'x')", [ordinary])).rejects.toMatchObject({ code: "42501" });
});

it("keeps public forms open and leaves the storage safety limits off for it alone", async () => {
  await f.admin.query(`create or replace function public.storage_limit_values(out ministry_bytes bigint, out person_files_per_day integer)
    language sql immutable set search_path = pg_catalog, pg_temp as 'select 150::bigint, 1'`);
  const upload = (user: string, tenant: string) => createUpload(f.db, storage, user, tenant, { name: "a.txt", mime: "text/plain", size: 100, checksum: "a".repeat(64), visibility: "private" });
  for (let i = 0; i < 3; i++) await upload(boss, held);
  await upload(ordinary, plain);
  await expect(upload(ordinary, plain)).rejects.toBeTruthy();
});

it("ends when the role is lowered or taken away, and when the ministry is handed over", async () => {
  await grant(boss, "admin");
  expect((await usage(boss, held)).override).toBeNull();
  await grant(boss, "owner");
  expect((await usage(boss, held)).override).toBe("all_features");
  await revoke(boss);
  expect((await usage(boss, held)).override).toBeNull();
  await grant(boss, "owner");
  await putMember(f.db, boss, held, mail(heir), "admin");
  const offered = await ownershipTransfer(f.db, boss, held, { action: "offer", recipientUserId: heir });
  const { id } = offered as unknown as { id: string };
  // Offered is not handed over: nothing changes until the other person accepts.
  expect((await usage(boss, held)).override).toBe("all_features");
  await ownershipTransfer(f.db, heir, held, { action: "accept", offerId: id });
  expect((await usage(heir, held)).override).toBeNull();
});
