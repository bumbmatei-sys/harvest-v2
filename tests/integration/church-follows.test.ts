import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { listChurches, setChurchFollow } from "../../src/server/personal-churches";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { readMinistryProfile, saveMinistryProfile } from "../../src/server/ministry-profile";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// R5-6 Churches: following goes through church_follow(), which checks the verified directory; each person sees and changes only their own follows.
const owner = "follow-owner", ann = "follow-ann", bob = "follow-bob", staffAdmin = "follow-staff";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([owner, ann, bob, staffAdmin].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Follow fixture", "church")).tenantId;
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staffAdmin]);
  await saveMinistryProfile(f.db, owner, tenant, { version: 0, published: true,
    fields: { name: { value: "Grace Chapel", visibility: "public" } },
    locations: [{ name: "Chapel", address1: "1 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("follows only a verified, listed church; each person has their own follows; the app role cannot insert directly", async () => {
  await expect(setChurchFollow(f.db, ann, { tenantId: tenant, follow: true })).rejects.toMatchObject({ status: 404 });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  await expect(setChurchFollow(f.db, ann, { tenantId: tenant, follow: true })).rejects.toMatchObject({ status: 404 });
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  await expect(setChurchFollow(f.db, ann, { tenantId: tenant, follow: true })).resolves.toEqual({ tenantId: tenant, following: true });
  await expect(setChurchFollow(f.db, ann, { tenantId: tenant, follow: true })).resolves.toEqual({ tenantId: tenant, following: true });
  expect((await listChurches(f.db, ann)).items).toMatchObject([{ ministryId: tenant, name: "Grace Chapel", following: true }]);
  expect((await listChurches(f.db, bob)).items).toMatchObject([{ ministryId: tenant, following: false }]);
  await expect(withUser(f.db, bob, tx => tx.execute(sql`insert into church_follows (user_id, tenant_id) values (${bob}, ${tenant}::uuid)`))).rejects.toThrow();
  await expect(setChurchFollow(f.db, bob, { tenantId: tenant, follow: false })).resolves.toEqual({ tenantId: tenant, following: false });
  expect((await listChurches(f.db, ann)).items[0].following).toBe(true);
  await setChurchFollow(f.db, ann, { tenantId: tenant, follow: false });
  expect((await listChurches(f.db, ann)).items[0].following).toBe(false);
  // A verified, opted-in church whose profile is unpublished is not in the directory, so it cannot be followed either.
  const version = async () => (await readMinistryProfile(f.db, owner, tenant) as { version: number }).version;
  await saveMinistryProfile(f.db, owner, tenant, { version: await version(), published: false });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  await expect(setChurchFollow(f.db, bob, { tenantId: tenant, follow: true })).rejects.toMatchObject({ status: 404 });
  await saveMinistryProfile(f.db, owner, tenant, { version: await version(), published: true });
  await expect(setChurchFollow(f.db, bob, { tenantId: tenant, follow: true })).resolves.toMatchObject({ following: true });
  await setChurchFollow(f.db, bob, { tenantId: tenant, follow: false });
  // Unlisting hides the church from the list while the follow row is kept private to its owner.
  await setChurchFollow(f.db, ann, { tenantId: tenant, follow: true });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  expect((await listChurches(f.db, ann)).items).toEqual([]);
});
