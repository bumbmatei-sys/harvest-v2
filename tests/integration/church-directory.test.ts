import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async original => ({
  ...await original<typeof import("../../src/db/client")>(), getDb: () => f.db,
}));
import { sql } from "drizzle-orm";
import { GET } from "../../src/app/api/public/churches/route";
import { users } from "../../src/db/schema";
import { churchDirectoryListingEnabled, searchChurchDirectory, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { staffChurchDirectoryQueue, staffVerifyChurch } from "../../src/server/platform/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

const owner = "directory-owner", outsider = "directory-outsider", staffAdmin = "directory-staff-admin", reviewer = "directory-reviewer";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const all = { name: null, cityRegion: null, after: null };

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([owner, outsider, staffAdmin, reviewer].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Directory fixture", "church")).tenantId;
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staffAdmin]);
  await f.admin.query("select public.platform_staff_grant($1, 'helper', 'ops@harvest')", [reviewer]);
  await saveMinistryProfile(f.db, owner, tenant, {
    version: 0, published: true,
    fields: {
      name: { value: "Grace Chapel", visibility: "public" },
      website: { value: "https://grace.example.invalid", visibility: "public" },
      email: { value: "private@example.invalid", visibility: "staff" },
      tradition: { value: "Members only", visibility: "members" },
    },
    locations: [
      { name: "Chapel", address1: "1 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" },
      { name: "Private address", address1: "2 Example Road", city: "Private City", country: "GB", primary: false, visibility: "staff" },
    ],
  });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("requires both verification and opt-in and searches only public profile values", async () => {
  await expect(setChurchDirectoryOptIn(f.db, outsider, tenant, { optedIn: true })).rejects.toMatchObject({ status: 404 });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  expect(await searchChurchDirectory(f.db, all)).toEqual({ items: [], next: null });

  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  for (const cityRegion of ["lincoln", "MIDLANDS"]) {
    const response = await GET(new Request(`https://app.example.invalid/api/public/churches?name=grace&cityRegion=${cityRegion}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [{
      ministryId: tenant, name: "Grace Chapel", fields: { website: "https://grace.example.invalid" },
      locations: [{ name: "Chapel", city: "Lincoln", region: "Midlands", country: "GB", serviceTimes: [] }],
    }], next: null });
  }
  expect(await searchChurchDirectory(f.db, { ...all, cityRegion: "Private City" })).toEqual({ items: [], next: null });
  expect(await searchChurchDirectory(f.db, { ...all, name: "%" })).toEqual({ items: [], next: null });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  expect(await searchChurchDirectory(f.db, all)).toEqual({ items: [], next: null });
});

it("prevents application and worker table access even with an injected setting", async () => {
  await expect(withUser(f.db, owner, async tx => {
    await tx.execute(sql`select set_config('app.church_directory_read', 'on', true)`);
    return tx.execute(sql`update public.church_directory_entries set verified_at = now()`);
  })).rejects.toThrow();
  await expect(f.workerPool.query("select * from public.church_directory_entries")).rejects.toMatchObject({ code: "42501" });
});

it("lets only Harvest staff admins verify a listing, shows them public data only and audits each step", async () => {
  // The ministry's own owner, a staff reviewer and an outsider can't verify or read the queue.
  for (const user of [owner, reviewer, outsider]) {
    await expect(staffVerifyChurch(f.db, user, tenant, { verified: true })).rejects.toMatchObject({ status: 404 });
    await expect(staffChurchDirectoryQueue(f.db, user, "pending")).rejects.toMatchObject({ status: 404 });
  }
  await expect(staffVerifyChurch(f.db, staffAdmin, tenant, { verified: "yes" })).rejects.toMatchObject({ status: 400 });
  await expect(staffChurchDirectoryQueue(f.db, staffAdmin, "approved")).rejects.toMatchObject({ status: 400 });

  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  const [{ verified_at: first }] = (await f.admin.query("select verified_at from church_directory_entries where tenant_id = $1", [tenant])).rows;
  expect(first).not.toBeNull();
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "verified")).items).toEqual([{
    ministryId: tenant, name: "Grace Chapel", seen: expect.any(String), verifiedAt: expect.any(String),
    expired: false, changed: false, suspended: false, reason: null, method: null, evidence: null, publicVenues: false, reports: [], duplicates: [], approved: null, current: null,
    locations: [{ name: "Chapel", address1: expect.any(String), address2: null, city: "Lincoln", region: "Midlands", postalCode: null, country: "GB" }],
  }]);
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items).toEqual([]);

  // Verifying again keeps the first verification time. Unverifying moves the listing back to pending and out of the search.
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  expect((await f.admin.query("select verified_at from church_directory_entries where tenant_id = $1", [tenant])).rows).toEqual([{ verified_at: first }]);
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: false });
  expect(await searchChurchDirectory(f.db, all)).toEqual({ items: [], next: null });
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items.map(item => item.ministryId)).toEqual([tenant]);

  // A ministry with no listing row can't be verified.
  const other = (await createWorkspace(f.db, outsider, "No listing", "church")).tenantId;
  await expect(staffVerifyChurch(f.db, staffAdmin, other, { verified: true })).rejects.toMatchObject({ status: 404 });

  const audit = (await f.admin.query("select actor_id, action from platform_staff_audit where action like 'church_directory.%' order by created_at")).rows;
  expect(audit.every(row => row.actor_id === staffAdmin)).toBe(true);
  expect(audit.map(row => row.action)).toEqual(expect.arrayContaining(["church_directory.verify", "church_directory.unverify", "church_directory.queue"]));
});

it("keeps the public listing and staff routes off in production", () => {
  expect(churchDirectoryListingEnabled({ NODE_ENV: "test" })).toBe(true);
  expect(churchDirectoryListingEnabled({ NODE_ENV: "production" })).toBe(false);
  expect(churchDirectoryListingEnabled({ NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
  expect(churchDirectoryListingEnabled({ NODE_ENV: "development", HARVEST_ENV: "production" })).toBe(false);
});
