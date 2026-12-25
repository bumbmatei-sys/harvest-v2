import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { ministryClosings, users } from "@/db/schema";
import { withTenant } from "@/server/tenancy";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const owner = "closing-owner", admin = "closing-admin";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values([owner, admin].map((id) => ({ id, name: id, email: `${id}-${randomUUID()}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic closing")).tenantId;
  other = (await createWorkspace(f.db, admin, "Synthetic staying")).tenantId;
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin')", [tenant, admin]);
}, 120_000);
afterAll(async () => { await f?.close(); });

const set = (actor: string, name: string, close: boolean) => withTenant(f.db, actor, tenant, "workspace:read",
  async (tx) => (await tx.execute<{ v: string }>(sql`select public.ministry_set_closing(${tenant}::uuid, ${name}, ${close}) as v`)).rows[0]!.v, { allowClosing: true });
const open = (actor: string, ministry = tenant) => withTenant(f.db, actor, ministry, "workspace:read", async () => true);

it("lets only the owner close it, by its name, and refuses the staff API until it is undone", async () => {
  expect(await set(admin, "Synthetic closing", true)).toBe("not_owner");
  expect(await set(owner, "Synthetic", true)).toBe("wrong_name");
  expect(await open(owner)).toBe(true);
  expect(await set(owner, " Synthetic closing ", true)).toBe("done");
  expect(await set(owner, "Synthetic closing", true)).toBe("unchanged");
  for (const actor of [owner, admin]) await expect(open(actor)).rejects.toMatchObject({ status: 409, details: { code: "MINISTRY_CLOSING" } });
  // The other ministry, and the same person in it, are untouched.
  expect(await open(admin, other)).toBe(true);
  expect(await set(admin, "Synthetic closing", false)).toBe("not_owner");
  expect(await set(owner, "Synthetic closing", false)).toBe("done");
  expect(await open(admin)).toBe(true);
  const written = (await f.admin.query("select kind, tenant_id, subject_id from restore_journal where kind like 'ministry\\_%' and kind <> 'ministry_member_removed' order by seq")).rows;
  expect(written).toEqual(["ministry_closed", "ministry_reopened"].map((kind) => ({ kind, tenant_id: tenant, subject_id: tenant })));
});

it("lets the app read its own ministry's closing and write none", async () => {
  await set(owner, "Synthetic closing", true);
  const own = await withTenant(f.db, owner, tenant, "workspace:read", (tx) => tx.select().from(ministryClosings), { allowClosing: true });
  expect(own.map((row) => row.closedBy)).toEqual([owner]);
  await expect(withTenant(f.db, owner, tenant, "workspace:read", (tx) => tx.delete(ministryClosings).where(eq(ministryClosings.tenantId, tenant)), { allowClosing: true }))
    .rejects.toMatchObject({ cause: { code: "42501" } });
  // Outside its ministry nothing is visible, and the function does nothing.
  expect(await withTenant(f.db, admin, other, "workspace:read", (tx) => tx.select().from(ministryClosings))).toEqual([]);
  expect(await withTenant(f.db, admin, other, "workspace:read",
    async (tx) => (await tx.execute<{ v: string }>(sql`select public.ministry_set_closing(${tenant}::uuid, 'Synthetic closing', false) as v`)).rows[0]!.v)).toBe("not_found");
});
