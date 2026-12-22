import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { claimChurchListing, confirmChurchListing, readChurchListing, reportChurchListing, searchChurchDirectory, directoryChurch } from "../../src/server/church-directory";
import { staffChurchDirectoryQueue, staffDecideChurch, staffVerifyChurch } from "../../src/server/platform/church-directory";
import { readMinistryProfile, saveMinistryProfile } from "../../src/server/ministry-profile";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// U06-01: claim, verify, reject, report, suspend, duplicate hint and the 12 months a listing stays current.
const owner = "claim-owner", twin = "claim-twin", ann = "claim-ann", staffAdmin = "claim-staff";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const claim = { method: "website", evidence: "grace.example", publicVenues: true };
const listed = async () => (await searchChurchDirectory(f.db, { name: "Grace", cityRegion: null, after: null })).items.map(c => c.ministryId);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, twin, ann, staffAdmin].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Claim fixture", "church")).tenantId;
  other = (await createWorkspace(f.db, twin, "Claim twin", "church")).tenantId;
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staffAdmin]);
  for (const [who, id] of [[owner, tenant], [twin, other]]) await saveMinistryProfile(f.db, who, id, { version: 0, published: true,
    fields: { name: { value: "Grace Chapel", visibility: "public" } },
    locations: [{ name: "Chapel", address1: "1 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("needs an owner and the public-venue confirmation", async () => {
  await expect(claimChurchListing(f.db, ann, tenant, claim)).rejects.toMatchObject({ status: 404 });
  await expect(claimChurchListing(f.db, owner, tenant, { ...claim, publicVenues: false })).rejects.toThrow();
  await expect(claimChurchListing(f.db, owner, tenant, { ...claim, evidence: "" })).rejects.toThrow();
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "off" });
  await expect(readChurchListing(f.db, ann, tenant)).rejects.toMatchObject({ status: 404 });
});

it("goes from waiting to rejected to listed, and staff see likely duplicates", async () => {
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "pending", publicVenues: true });
  await claimChurchListing(f.db, twin, other, claim);
  const queue = await staffChurchDirectoryQueue(f.db, staffAdmin, "pending");
  expect(queue.items.find(item => item.ministryId === tenant)).toMatchObject({ method: "website", evidence: "grace.example", publicVenues: true, duplicates: [{ ministryId: other }] });
  await expect(staffDecideChurch(f.db, ann, tenant, { action: "reject", reason: "No" })).rejects.toMatchObject({ status: 404 });
  await staffDecideChurch(f.db, staffAdmin, tenant, { action: "reject", reason: "The website does not name this church." });
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "rejected", reason: "The website does not name this church." });
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "pending" });
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "listed" });
  expect(await listed()).toEqual([tenant]);
});

it("reminds before the year ends, stays through 30 days of grace, then hides until the owner confirms", async () => {
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '11 months 10 days' where tenant_id = $1", [tenant]);
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "due" });
  expect((await ministryHomeOverview(f.db, owner, tenant)).listing).toMatchObject({ hidden: false });
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '12 months 20 days' where tenant_id = $1", [tenant]);
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "due" });
  expect(await listed()).toEqual([tenant]);
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '14 months' where tenant_id = $1", [tenant]);
  expect(await listed()).toEqual([]);
  expect((await ministryHomeOverview(f.db, owner, tenant)).listing).toMatchObject({ hidden: true });
  await expect(directoryChurch(f.db, tenant)).rejects.toMatchObject({ status: 404 });
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "expired" });
  expect(await confirmChurchListing(f.db, owner, tenant)).toMatchObject({ state: "listed" });
  expect(await listed()).toEqual([tenant]);
});

it("queues a changed address again without hiding the listing", async () => {
  const version = (await readMinistryProfile(f.db, owner, tenant) as { version: number }).version;
  await saveMinistryProfile(f.db, owner, tenant, { version, locations: [{ name: "Chapel", address1: "2 Other Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
  expect(await listed()).toEqual([tenant]);
  const changed = (await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items.find(item => item.ministryId === tenant);
  expect(changed).toMatchObject({ changed: true });
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items.map(item => item.ministryId)).not.toContain(tenant);
});

it("takes reports without naming the reporter, and a suspended listing cannot bring itself back", async () => {
  await expect(reportChurchListing(f.db, ann, other, { kind: "closed" })).rejects.toMatchObject({ status: 404 });
  await reportChurchListing(f.db, ann, tenant, { kind: "private_place", detail: "This is a home." });
  await reportChurchListing(f.db, ann, tenant, { kind: "private_place", detail: "This is a family home." });
  const [item] = (await staffChurchDirectoryQueue(f.db, staffAdmin, "reported")).items;
  expect(item.reports).toMatchObject([{ kind: "private_place", detail: "This is a family home." }]);
  expect(JSON.stringify(item)).not.toContain(ann);
  await staffDecideChurch(f.db, staffAdmin, tenant, { action: "suspend", reason: "A private home." });
  expect(await listed()).toEqual([]);
  expect(await confirmChurchListing(f.db, owner, tenant)).toMatchObject({ state: "suspended" });
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "suspended", reason: "A private home." });
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "reported")).items).toEqual([]);
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "suspended")).items.map(i => i.ministryId)).toEqual([tenant]);
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  expect(await listed()).toEqual([tenant]);
});
