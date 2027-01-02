import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { churchMapMarks, claimChurchListing, directoryChurch, directoryMinistry, nearbyChurches, previewMinistryListing, readChurchListing, reportChurchListing,
  searchChurchDirectory, searchMinistryDirectory, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { staffChurchDirectoryQueue, staffDecideChurch, staffVerifyChurch } from "../../src/server/platform/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// Migration 0444: listings for ministries that are not churches, in the church directory's table and staff review.
const missionary = "ml-missionary", charity = "ml-charity", maker = "ml-maker", pastor = "ml-pastor", ann = "ml-ann", staff = "ml-staff";
let f: Awaited<ReturnType<typeof testDatabase>>, quiet: string, open: string, church: string, creator: string;
const claim = { method: "website", evidence: "example.org", publicVenues: false };
const everywhere = { west: -180, south: -90, east: 180, north: 90 };
const venue = { name: "Hall", address1: "9 Hidden Lane", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public", latitude: 53.23, longitude: -0.54 };
const found = async (question: Record<string, unknown>) => (await searchMinistryDirectory(f.db, question)).items.map(item => item.ministryId);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([missionary, charity, maker, pastor, ann, staff].map(id => ({ id, name: id, email: `${id}@example.invalid` })));
  quiet = (await createWorkspace(f.db, missionary, "Quiet fixture", "evangelist_missionary")).tenantId;
  open = (await createWorkspace(f.db, charity, "Open fixture", "ministry_nonprofit")).tenantId;
  church = (await createWorkspace(f.db, pastor, "Church fixture", "church")).tenantId;
  creator = (await createWorkspace(f.db, maker, "Maker fixture", "creator")).tenantId;
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  for (const [who, id, name] of [[missionary, quiet, "Harbour Mission"], [charity, open, "Harbour Relief"], [pastor, church, "Harbour Church"], [maker, creator, "Harbour Maker"]])
    await saveMinistryProfile(f.db, who, id, { version: 0, published: true, fields: { name: { value: name, visibility: "public" }, email: { value: "private@example.invalid", visibility: "staff" } }, locations: [venue] });
}, 120_000);
afterAll(async () => { await f?.close(); });

it("shows the owner what would become public before anything is saved", async () => {
  await expect(previewMinistryListing(f.db, ann, quiet, { publicVenues: false })).rejects.toMatchObject({ status: 404 });
  const preview = await previewMinistryListing(f.db, missionary, quiet, { publicVenues: false });
  expect(preview).toMatchObject({ name: "Harbour Mission", kind: "evangelist_missionary", area: {}, locations: [] });
  expect(JSON.stringify(preview)).not.toMatch(/Hidden Lane|Lincoln|private@/);
  expect(await readChurchListing(f.db, missionary, quiet)).toMatchObject({ state: "off", kind: "evangelist_missionary" });
  expect((await f.admin.query("select count(*)::int as n from church_directory_entries")).rows[0].n).toBe(0);
});

it("lists a ministry with no place, which no place, distance or map finds", async () => {
  await f.admin.query("insert into user_profiles (user_id, city_region, country) values ($1, 'Valletta', 'MT') on conflict (user_id) do update set city_region = 'Valletta', country = 'MT'", [missionary]);
  expect(await claimChurchListing(f.db, missionary, quiet, claim)).toMatchObject({ state: "pending", publicVenues: false, area: {} });
  expect(await found({})).toEqual([]);
  const queued = (await staffChurchDirectoryQueue(f.db, staff, "pending")).items.find(item => item.ministryId === quiet);
  expect(queued).toMatchObject({ kind: "evangelist_missionary", area: {} });
  await staffVerifyChurch(f.db, staff, quiet, { verified: true });
  expect(await found({})).toEqual([quiet]);
  expect(await found({ name: "harbour", kind: "evangelist_missionary" })).toEqual([quiet]);
  expect(await found({ kind: "ministry_nonprofit" })).toEqual([]);
  for (const place of ["Lincoln", "Midlands", "GB", "Valletta", "Hidden"]) expect(await found({ place })).toEqual([]);
  const card = await directoryMinistry(f.db, quiet);
  expect(card).toMatchObject({ area: {}, locations: [] });
  expect(JSON.stringify(card)).not.toMatch(/Hidden Lane|Lincoln|53\.23|Valletta|private@/);
});

it("is never a church: not in the church list, map, distance, page card or follow", async () => {
  expect((await searchChurchDirectory(f.db, { name: "Harbour", cityRegion: null, after: null })).items).toEqual([]);
  expect((await churchMapMarks(f.db, { area: everywhere })).points).toEqual([]);
  expect((await nearbyChurches(f.db, { point: { latitude: 53.23, longitude: -0.54 }, radiusKm: 500 })).items).toEqual([]);
  await expect(directoryChurch(f.db, quiet)).rejects.toMatchObject({ status: 404 });
});

it("shows only the area a ministry chose, and queues a changed one for staff", async () => {
  expect(await claimChurchListing(f.db, missionary, quiet, { ...claim, area: { country: "ro" } })).toMatchObject({ area: { country: "RO" }, changePending: true });
  expect(await found({ place: "RO" })).toEqual([quiet]);
  expect(await found({ place: "Lincoln" })).toEqual([]);
  expect((await directoryMinistry(f.db, quiet)).locations).toEqual([]);
  expect((await staffChurchDirectoryQueue(f.db, staff, "pending")).items.map(item => item.ministryId)).toContain(quiet);
  expect(await claimChurchListing(f.db, missionary, quiet, claim)).toMatchObject({ area: {} });
  expect(await found({ place: "RO" })).toEqual([]);
});

it("gives venues out only once they are confirmed public and staff have seen that, and never a street address", async () => {
  await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" } });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  expect((await directoryMinistry(f.db, open)).locations).toEqual([]);
  expect(await claimChurchListing(f.db, charity, open, { ...claim, publicVenues: true })).toMatchObject({ state: "pending" });
  await expect(directoryMinistry(f.db, open)).rejects.toMatchObject({ status: 404 });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  const card = await directoryMinistry(f.db, open);
  expect(card.locations).toMatchObject([{ city: "Lincoln", latitude: 53.23 }]);
  expect(JSON.stringify(card)).not.toContain("Hidden Lane");
  expect((await churchMapMarks(f.db, { area: everywhere })).points).toEqual([]);
});

it("takes a report, and disappears at once when suspended or withdrawn", async () => {
  expect(await reportChurchListing(f.db, ann, open, { kind: "not_a_ministry" })).toEqual({ reported: true });
  await staffDecideChurch(f.db, staff, open, { action: "suspend", reason: "Checking." });
  expect(await found({})).toEqual([quiet]);
  await claimChurchListing(f.db, missionary, quiet, { ...claim, area: { city: "Nowhere" } });
  await setChurchDirectoryOptIn(f.db, missionary, quiet, { optedIn: false });
  expect(await found({})).toEqual([]);
  await expect(directoryMinistry(f.db, quiet)).rejects.toMatchObject({ status: 404 });
  expect((await f.admin.query("select area_city, area_region, area_country from church_directory_entries where tenant_id = $1", [quiet])).rows[0])
    .toEqual({ area_city: null, area_region: null, area_country: null });
});

it("keeps a church a church, and gives a creator no listing", async () => {
  await expect(claimChurchListing(f.db, pastor, church, claim)).rejects.toMatchObject({ status: 400 });
  await expect(claimChurchListing(f.db, pastor, church, { ...claim, publicVenues: true, area: { city: "Lincoln" } })).rejects.toMatchObject({ status: 400 });
  await expect(claimChurchListing(f.db, maker, creator, { ...claim, publicVenues: true })).rejects.toMatchObject({ status: 404 });
  expect(await claimChurchListing(f.db, pastor, church, { ...claim, publicVenues: true })).toMatchObject({ state: "pending", kind: "church" });
  await staffVerifyChurch(f.db, staff, church, { verified: true });
  expect((await searchChurchDirectory(f.db, { name: "Harbour", cityRegion: null, after: null })).items.map(item => item.ministryId)).toEqual([church]);
  expect(await found({})).toEqual([]);
});

it("leaves the directory when the ministry changes what kind it is (ministry_kind_leaves_directory)", async () => {
  await f.admin.query("update workspaces set audience = 'ministry_nonprofit' where tenant_id = $1", [church]);
  expect((await searchChurchDirectory(f.db, { name: "Harbour", cityRegion: null, after: null })).items).toEqual([]);
  expect(await found({})).toEqual([]);
  expect(await readChurchListing(f.db, pastor, church)).toMatchObject({ state: "off", kind: "ministry_nonprofit" });
});

it("gives the application role no way to the helpers", async () => {
  for (const fn of ["ministry_listing_kind(uuid)", "ministry_directory_card(uuid)", "ministry_directory_projection(uuid,text,jsonb,boolean)"])
    expect((await f.admin.query("select has_function_privilege('harvest_app', $1, 'execute') as may", [`public.${fn}`])).rows[0].may).toBe(false);
});
