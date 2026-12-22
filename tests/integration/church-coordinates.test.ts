import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { publicMinistryProfile, readMinistryProfile, saveMinistryProfile } from "../../src/server/ministry-profile";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";

const owner = "pin-owner", admin = "pin-admin", member = "pin-member";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, version = 0, id = "";

const location = { name: "Chapel", address1: "1 Example Road", city: "Lincoln", country: "GB", primary: true, visibility: "public" as const };
async function save(user: string, extra: Record<string, unknown> = {}) {
  const result = await saveMinistryProfile(f.db, user, tenant, {
    version, published: true, fields: { name: { value: "Pin Chapel", visibility: "public" } },
    locations: [{ ...location, ...(id ? { id } : {}), ...extra }],
  });
  version = result.version;
  const read = await readMinistryProfile(f.db, owner, tenant) as unknown as { locations: { id: string; latitude: number | null; longitude: number | null; pinCheck: boolean }[] };
  id = read.locations[0].id;
  return read.locations[0];
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, admin, member].map(user => ({ id: user, name: user, email: `${user}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Pin fixture", "church")).tenantId;
  await putMember(f.db, owner, tenant, `${admin}@example.invalid`, "admin");
  await putMember(f.db, owner, tenant, `${member}@example.invalid`, "member");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("starts without a pin and lets the owner place, round and remove one", async () => {
  expect(await save(owner)).toMatchObject({ latitude: null, longitude: null });
  expect(await save(owner, { latitude: 53.234567891, longitude: -0.538765432 })).toMatchObject({ latitude: 53.23457, longitude: -0.53877 });
  // Left out keeps the stored pin.
  expect(await save(owner)).toMatchObject({ latitude: 53.23457, longitude: -0.53877 });
  expect(await save(owner, { latitude: null, longitude: null })).toMatchObject({ latitude: null, longitude: null });
});

it("refuses half a pin and coordinates off the globe", async () => {
  for (const bad of [{ latitude: 10 }, { longitude: 10 }, { latitude: 10, longitude: null }, { latitude: 90.1, longitude: 0 }, { latitude: 0, longitude: -180.1 }, { latitude: Number.NaN, longitude: 0 }]) {
    await expect(save(owner, bad)).rejects.toThrow();
  }
  // The database holds the same rule for any other writer.
  for (const bad of ["latitude = 10", "latitude = 91, longitude = 0", "latitude = 0, longitude = 181"]) {
    await expect(f.admin.query(`update ministry_locations set ${bad} where tenant_id = $1`, [tenant])).rejects.toMatchObject({ code: "23514" });
  }
});

it("lets only the owner set or move a pin, in the service and in the database", async () => {
  await expect(save(admin, { latitude: 1, longitude: 2 })).rejects.toMatchObject({ status: 404 });
  await expect(withTenant(f.db, admin, tenant, "workspace:read", tx => tx.execute(
    sql`update public.ministry_locations set latitude = 1, longitude = 2 where tenant_id = ${tenant}::uuid`))).rejects.toThrow();
  await save(owner, { latitude: 10, longitude: 20 });
  // An admin saving the page unchanged, with or without the pin in the body, keeps it.
  expect(await save(admin)).toMatchObject({ latitude: 10, longitude: 20 });
  expect(await save(admin, { latitude: 10, longitude: 20 })).toMatchObject({ latitude: 10, longitude: 20 });
  await expect(save(admin, { latitude: 10.5, longitude: 20 })).rejects.toMatchObject({ status: 404 });
  await expect(save(admin, { confirmPin: true })).rejects.toMatchObject({ status: 404 });
});

it("hides the pin after a new address until the owner confirms or moves it", async () => {
  expect(await save(owner, { latitude: 10, longitude: 20 })).toMatchObject({ pinCheck: false });
  // Whoever changes the address, the old pin is flagged, not shown and not lost.
  expect(await save(admin, { address1: "9 Moved Street" })).toMatchObject({ latitude: 10, longitude: 20, pinCheck: true });
  await expect(withTenant(f.db, admin, tenant, "workspace:read", tx => tx.execute(
    sql`update public.ministry_locations set pin_check = false where tenant_id = ${tenant}::uuid`))).rejects.toThrow();
  // Saving again without looking changes nothing; confirming clears it.
  expect(await save(owner, { address1: "9 Moved Street", latitude: 10, longitude: 20 })).toMatchObject({ pinCheck: true });
  expect(await save(owner, { address1: "9 Moved Street", latitude: 10, longitude: 20, confirmPin: true })).toMatchObject({ pinCheck: false });
  expect(await save(owner, { address1: "10 Moved Street", confirmPin: true })).toMatchObject({ pinCheck: false });
  expect(await save(owner, { address1: "11 Moved Street" })).toMatchObject({ pinCheck: true });
  expect(await save(owner, { address1: "12 Moved Street", latitude: 11, longitude: 21 })).toMatchObject({ pinCheck: false });
});

it("never puts coordinates on the public ministry page or in a member's read", async () => {
  await save(owner, { latitude: 10, longitude: 20 });
  const page = await publicMinistryProfile(f.db, tenant);
  expect(page.locations).toHaveLength(1);
  expect(JSON.stringify(page)).not.toMatch(/latitude|longitude|pin_?check/i);
  expect(JSON.stringify(await readMinistryProfile(f.db, member, tenant))).not.toMatch(/latitude|longitude/);
});
