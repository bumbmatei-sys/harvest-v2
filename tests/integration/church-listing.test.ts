import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { churchMapMarks, claimChurchListing, confirmChurchListing, setChurchDirectoryOptIn, readChurchListing, reportChurchListing, searchChurchDirectory, directoryChurch } from "../../src/server/church-directory";
import { staffChurchDirectoryQueue, staffDecideChurch, staffVerifyChurch } from "../../src/server/platform/church-directory";
import { readMinistryProfile, saveMinistryProfile } from "../../src/server/ministry-profile";
import { ministryHomeOverview } from "../../src/server/home-overview";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// U06-01: claim, verify, reject, report, suspend, duplicate hint and the 12 months a listing stays current.
const owner = "claim-owner", twin = "claim-twin", ann = "claim-ann", staffAdmin = "claim-staff";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const claim = { method: "website", evidence: "grace.example", publicVenues: true };
const listed = async () => (await searchChurchDirectory(f.db, { name: "Grace", cityRegion: null, after: null })).items.map(c => c.ministryId);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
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

const save = async (address1: string, published = true) => {
  const { version } = await readMinistryProfile(f.db, owner, tenant) as { version: number };
  await saveMinistryProfile(f.db, owner, tenant, { version, published, locations: [{ name: "Chapel", address1, city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
};
const card = async () => (await f.admin.query("select public.church_directory_card($1) as card", [tenant])).rows[0].card;
const everywhere = async () => ({ search: await listed(), card: await card() !== null,
  map: JSON.stringify(await churchMapMarks(f.db, { area: { west: -180, south: -90, east: 180, north: 90 }, name: "Grace" })) });

it("comes back at once after opting out only when nothing changed since staff approved it", async () => {
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "listed", changePending: false });
  expect(await listed()).toEqual([tenant]);
});

it("says a change of a listed church is being checked, and shows staff the old and the new facts", async () => {
  await save("3 New Road");
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "listed", changePending: true });
  const item = (await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items.find(i => i.ministryId === tenant)!;
  expect(item.approved?.addresses.join()).toContain("2 Other Road");
  expect(item.current).toMatchObject({ name: "Grace Chapel", addresses: ["3 New Road, Lincoln, Midlands, GB"] });
  expect(item.locations).toMatchObject([{ address1: "3 New Road" }]);
});

it("waits for staff after opting out and coming back with another address, and is listed once approved", async () => {
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "pending" });
  const hidden = await everywhere();
  expect(hidden).toMatchObject({ search: [], card: false });
  expect(hidden.map).not.toContain(tenant);
  await expect(directoryChurch(f.db, tenant)).rejects.toMatchObject({ status: 404 });
  expect((await staffChurchDirectoryQueue(f.db, staffAdmin, "pending")).items.find(i => i.ministryId === tenant)).toMatchObject({ changed: true });
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  expect(await listed()).toEqual([tenant]);
  expect(await card()).not.toBeNull();
});

it("takes no claim before the page is published, and says so while a claim waits on an unpublished page", async () => {
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  await save("4 Hidden Road", false);
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "off", published: false });
  await expect(claimChurchListing(f.db, owner, tenant, claim)).rejects.toMatchObject({ status: 409, message: "Publish your page first" });
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "off" });
  await save("4 Hidden Road");
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "pending", published: true });
  await save("4 Hidden Road", false);
  expect(await readChurchListing(f.db, owner, tenant)).toMatchObject({ state: "pending", published: false });
});

const facts = async (id: string) => (await f.admin.query("select verified_facts from church_directory_entries where tenant_id = $1", [id])).rows[0].verified_facts;
const sweep = async () => (await f.workerPool.query("select public.retention_run_rule('church_listing_facts') as outcome")).rows[0].outcome;

it("forgets the approved facts of a church that left long ago, and keeps those of an active or recently left one", async () => {
  await save("5 Kept Road");
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: false });
  await staffVerifyChurch(f.db, staffAdmin, tenant, { verified: true });
  await staffVerifyChurch(f.db, staffAdmin, other, { verified: true });
  // Old approval but still listed: kept. Left recently: kept.
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '14 months' where tenant_id = $1", [other]);
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  expect(await sweep()).toMatchObject({ anonymised: 0, errorCode: null });
  expect(await facts(tenant)).not.toBeNull();
  expect(await facts(other)).not.toBeNull();
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '12 months 31 days' where tenant_id = $1", [tenant]);
  expect(await sweep()).toMatchObject({ anonymised: 1, errorCode: null });
  expect(await facts(tenant)).toBeNull();
  expect(await facts(other)).not.toBeNull();
  expect(await sweep()).toMatchObject({ anonymised: 0, errorCode: null });
  expect(await claimChurchListing(f.db, owner, tenant, claim)).toMatchObject({ state: "pending" });
});
