import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { churchMapMarks, claimChurchListing, directoryChurch, directoryMinistry, nearbyChurches, previewMinistryListing, readChurchListing, reportChurchListing,
  searchChurchDirectory, searchMinistryDirectory, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { staffChurchDirectoryQueue, staffDecideChurch, staffVerifyChurch } from "../../src/server/platform/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// Migration 0445: listings for ministries that are not churches, in the church directory's table and staff review.
const missionary = "ml-missionary", charity = "ml-charity", maker = "ml-maker", pastor = "ml-pastor", ann = "ml-ann", staff = "ml-staff";
let f: Awaited<ReturnType<typeof testDatabase>>, quiet: string, open: string, church: string, creator: string;
const claim = { method: "website", evidence: "example.org", publicVenues: false };
const facts = async (id: string) => (await f.admin.query("select verified_facts from church_directory_entries where tenant_id = $1", [id])).rows[0].verified_facts as { area?: unknown; addresses: string[] } | null;
const place = async (id: string) => (await f.admin.query("select id from ministry_locations where tenant_id = $1 order by created_at limit 1", [id])).rows[0].id as string;
const everywhere = { west: -180, south: -90, east: 180, north: 90 };
const venue = { name: "Hall", address1: "9 Hidden Lane", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public", latitude: 53.23, longitude: -0.54 };
const found = async (question: Record<string, unknown>) => (await searchMinistryDirectory(f.db, question)).items.map(item => item.ministryId);

// The database owner may or may not obey row rules: every case holds with both.
describe.each([["an owner under row rules", true], ["an owner that bypasses row rules", false]])("%s", (_, restricted) => {
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: restricted });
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

it("shows only the area a ministry chose, and keeps none of what was taken back", async () => {
  expect(await claimChurchListing(f.db, missionary, quiet, { ...claim, area: { country: "ro" } })).toMatchObject({ area: { country: "RO" }, changePending: true });
  expect(await found({ place: "RO" })).toEqual([quiet]);
  expect(await found({ place: "Lincoln" })).toEqual([]);
  expect((await directoryMinistry(f.db, quiet)).locations).toEqual([]);
  expect((await staffChurchDirectoryQueue(f.db, staff, "pending")).items.map(item => item.ministryId)).toContain(quiet);
  await staffVerifyChurch(f.db, staff, quiet, { verified: true });
  // Approved with an area and no place: the approval holds no street address.
  expect(await facts(quiet)).toMatchObject({ area: { country: "RO" }, addresses: [] });
  expect(await claimChurchListing(f.db, missionary, quiet, claim)).toMatchObject({ area: {} });
  expect(await found({ place: "RO" })).toEqual([]);
  expect(JSON.stringify(await facts(quiet))).not.toMatch(/RO|Hidden Lane|area/);
});

it("shows a place only when it is confirmed by name, after staff saw it, and never a street address", async () => {
  const hall = await place(open);
  await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" } });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  expect((await directoryMinistry(f.db, open)).locations).toEqual([]);
  expect((await facts(open))!.addresses).toEqual([]);
  // A general yes confirms nothing, and somebody else's place is refused.
  expect((await claimChurchListing(f.db, charity, open, { ...claim, publicVenues: true })).places).toMatchObject([{ id: hall, shown: false }]);
  await expect(claimChurchListing(f.db, charity, open, { ...claim, places: [await place(quiet)] })).rejects.toMatchObject({ status: 400 });
  // The listing staff approved stays up; the newly confirmed place waits for them.
  expect(await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" }, places: [hall] })).toMatchObject({ state: "listed", places: [{ id: hall, shown: true, waiting: true }] });
  expect((await directoryMinistry(f.db, open)).locations).toEqual([]);
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  const card = await directoryMinistry(f.db, open);
  expect(card.locations).toMatchObject([{ city: "Lincoln", latitude: 53.23 }]);
  expect(JSON.stringify(card)).not.toContain("Hidden Lane");
  expect((await facts(open))!.addresses[0]).toContain("9 Hidden Lane");
  expect(await found({ place: "Lincoln", kind: "ministry_nonprofit" })).toEqual([open]);
  expect((await churchMapMarks(f.db, { area: everywhere })).points).toEqual([]);
});

it("does not show a place made public later until it is confirmed itself, and keeps the approved listing up meanwhile", async () => {
  await f.admin.query("insert into ministry_locations (tenant_id, name, address1, city, country, visibility, latitude, longitude) values ($1, 'Second', '2 Later Street', 'Boston', 'GB', 'public', 52.97, -0.02)", [open]);
  expect((await directoryMinistry(f.db, open)).locations).toHaveLength(1);
  expect(await found({ place: "Boston" })).toEqual([]);
  expect((await readChurchListing(f.db, charity, open)).places!.map(item => item.shown).sort()).toEqual([false, true]);
  const both = (await f.admin.query("select id from ministry_locations where tenant_id = $1", [open])).rows.map(row => row.id as string);
  const claimed = await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" }, places: both });
  // Still listed with what staff approved; only the new place waits, and staff see a change.
  expect(claimed).toMatchObject({ state: "listed", changePending: true });
  expect(claimed.places!.map(item => [item.name, item.shown, item.waiting]).sort()).toEqual([["Hall", true, false], ["Second", true, true]]);
  expect((await directoryMinistry(f.db, open)).locations.map(item => item.city)).toEqual(["Lincoln"]);
  expect(claimed.public!.locations.map(item => item.city)).toEqual(["Lincoln"]);
  expect(await found({ place: "Boston" })).toEqual([]);
  expect((await staffChurchDirectoryQueue(f.db, staff, "pending")).items.map(item => item.ministryId)).toContain(open);
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  expect((await directoryMinistry(f.db, open)).locations).toHaveLength(2);
  expect(await found({ place: "Boston" })).toEqual([open]);
  // Taken back is gone at once, and coming back waits again.
  const second = (await f.admin.query("select id from ministry_locations where tenant_id = $1 and name = 'Second'", [open])).rows[0].id as string;
  const hall = both.find(id => id !== second)!;
  await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" }, places: [hall] });
  expect(await found({ place: "Boston" })).toEqual([]);
  expect(await claimChurchListing(f.db, charity, open, { ...claim, area: { city: "Lincoln" }, places: both })).toMatchObject({ state: "listed" });
  expect(await found({ place: "Boston" })).toEqual([]);
  await f.admin.query("delete from ministry_locations where id = $1", [second]);
});

it("sends a newly confirmed place to staff also when its address line reads like an approved one", async () => {
  const waits = async () => (await staffChurchDirectoryQueue(f.db, staff, "pending")).items.map(item => item.ministryId);
  const twin = async (latitude: number) => (await f.admin.query("insert into ministry_locations (tenant_id, name, address1, city, country, visibility, latitude, longitude) values ($1, 'Twin', '', 'London', 'GB', 'public', $2, 0) returning id", [open, latitude])).rows[0].id as string;
  const a = await twin(51.5), b = await twin(51.6);
  await claimChurchListing(f.db, charity, open, { ...claim, places: [a] });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  expect(await waits()).not.toContain(open);
  // B instead of A: the same line, another place.
  expect(await claimChurchListing(f.db, charity, open, { ...claim, places: [b] })).toMatchObject({ state: "listed", changePending: true });
  expect(await waits()).toContain(open);
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  await claimChurchListing(f.db, charity, open, { ...claim, places: [a, b] });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  // A pin moves: the place is confirmed anew and waits, and staff see it.
  await f.admin.query("update ministry_locations set latitude = 51.7 where id = $1", [a]);
  // The owner is told which place to confirm again: the moved one, not the other.
  const again = async () => (await readChurchListing(f.db, charity, open)).places!.filter(item => item.again).map(item => item.id);
  expect(await again()).toEqual([a]);
  expect(await claimChurchListing(f.db, charity, open, { ...claim, places: [a, b] })).toMatchObject({ changePending: true });
  expect(await waits()).toContain(open);
  expect(await again()).toEqual([]);
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  expect(await waits()).not.toContain(open);
  await f.admin.query("delete from ministry_locations where id = any($1::uuid[])", [[a, b]]);
});

it("shows no ministry that is closing", async () => {
  await f.admin.query("insert into ministry_closings (tenant_id, closed_at, closed_by) values ($1, now(), 'ml-charity')", [open]);
  expect(await found({})).not.toContain(open);
  await expect(directoryMinistry(f.db, open)).rejects.toMatchObject({ status: 404 });
  await f.admin.query("delete from ministry_closings where tenant_id = $1", [open]);
  expect((await directoryMinistry(f.db, open)).ministryId).toBe(open);
});

it("drops the confirmation and the approved line when a place changes, is hidden or is taken back", async () => {
  const hall = (await f.admin.query("select id from ministry_locations where tenant_id = $1 and name = 'Hall'", [open])).rows[0].id as string;
  await f.admin.query("update ministry_locations set visibility = 'staff' where id = $1", [hall]);
  expect((await directoryMinistry(f.db, open)).locations).toEqual([]);
  expect((await facts(open))!.addresses).toEqual([]);
  // Public again is a new place: the old confirmation does not bring it back.
  await f.admin.query("update ministry_locations set visibility = 'public' where id = $1", [hall]);
  expect((await directoryMinistry(f.db, open)).locations).toEqual([]);
  await claimChurchListing(f.db, charity, open, { ...claim, places: [hall] });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
  await claimChurchListing(f.db, charity, open, claim);
  expect((await facts(open))!.addresses).toEqual([]);
  await claimChurchListing(f.db, charity, open, { ...claim, places: [hall] });
  await staffVerifyChurch(f.db, staff, open, { verified: true });
});

it("takes a report, and disappears at once when suspended or withdrawn, keeping nothing", async () => {
  expect(await reportChurchListing(f.db, ann, open, { kind: "not_a_ministry" })).toEqual({ reported: true });
  await staffDecideChurch(f.db, staff, open, { action: "suspend", reason: "Checking." });
  expect(await found({})).toEqual([quiet]);
  await claimChurchListing(f.db, missionary, quiet, { ...claim, area: { city: "Nowhere" } });
  await staffVerifyChurch(f.db, staff, quiet, { verified: true });
  await setChurchDirectoryOptIn(f.db, missionary, quiet, { optedIn: false });
  expect(await found({})).toEqual([]);
  await expect(directoryMinistry(f.db, quiet)).rejects.toMatchObject({ status: 404 });
  expect((await f.admin.query("select area_city, area_region, area_country, venue_marks, verified_facts, verified_at, claim_method, claim_evidence from church_directory_entries where tenant_id = $1", [quiet])).rows[0])
    .toEqual({ area_city: null, area_region: null, area_country: null, venue_marks: null, verified_facts: null, verified_at: null, claim_method: null, claim_evidence: null });
  // Coming back is checked again.
  expect(await claimChurchListing(f.db, missionary, quiet, claim)).toMatchObject({ state: "pending" });
});

it("keeps nothing when the page is made unlisted (unlisted_leaves_directory)", async () => {
  await claimChurchListing(f.db, missionary, quiet, { ...claim, area: { city: "Nowhere" } });
  await staffVerifyChurch(f.db, staff, quiet, { verified: true });
  await f.admin.query("insert into bio_pages (tenant_id, handle, visibility, draft, created_by) values ($1, 'quiet-mission', 'public', '{}', 'ml-missionary') on conflict (tenant_id) do nothing", [quiet]);
  await f.admin.query("update bio_pages set visibility = 'unlisted' where tenant_id = $1", [quiet]);
  expect((await f.admin.query("select opted_in, area_city, verified_facts, verified_at, claim_method, claim_evidence from church_directory_entries where tenant_id = $1", [quiet])).rows[0])
    .toEqual({ opted_in: false, area_city: null, verified_facts: null, verified_at: null, claim_method: null, claim_evidence: null });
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

it("approves only what staff saw: a place added or confirmed in between is looked at again", async () => {
  const seen = async (id: string) => (await staffChurchDirectoryQueue(f.db, staff, "verified")).items.find(item => item.ministryId === id)!.seen;
  const add = async (id: string, name: string) => (await f.admin.query("insert into ministry_locations (tenant_id, name, address1, city, country, visibility, latitude, longitude) values ($1, $2, '3 New Road', 'York', 'GB', 'public', 53.9, -1.1) returning id", [id, name])).rows[0].id as string;
  const before = await seen(church), approvedChurch = await facts(church);
  const annex = await add(church, "Annex");
  await expect(staffVerifyChurch(f.db, staff, church, { verified: true, seen: before })).rejects.toMatchObject({ status: 409 });
  expect(await facts(church)).toEqual(approvedChurch);
  await staffVerifyChurch(f.db, staff, church, { verified: true, seen: await seen(church) });
  expect((await facts(church))!.addresses).toHaveLength(2);
  await f.admin.query("delete from ministry_locations where id = $1", [annex]);
  await staffVerifyChurch(f.db, staff, church, { verified: true });

  // A ministry that is not a church: the owner confirms a place while staff look at the area alone.
  await f.admin.query("update bio_pages set visibility = 'public' where tenant_id = $1", [quiet]);
  await claimChurchListing(f.db, missionary, quiet, claim);
  await staffVerifyChurch(f.db, staff, quiet, { verified: true });
  const alone = await seen(quiet), hall = await place(quiet);
  await claimChurchListing(f.db, missionary, quiet, { ...claim, places: [hall] });
  await expect(staffVerifyChurch(f.db, staff, quiet, { verified: true, seen: alone })).rejects.toMatchObject({ status: 409 });
  expect((await directoryMinistry(f.db, quiet)).locations).toEqual([]);
  await staffVerifyChurch(f.db, staff, quiet, { verified: true, seen: await seen(quiet) });
  expect((await directoryMinistry(f.db, quiet)).locations).toHaveLength(1);
  await setChurchDirectoryOptIn(f.db, missionary, quiet, { optedIn: false });
});

it("leaves the directory when the ministry changes what kind it is (ministry_kind_leaves_directory)", async () => {
  await f.admin.query("update workspaces set audience = 'ministry_nonprofit' where tenant_id = $1", [church]);
  expect((await searchChurchDirectory(f.db, { name: "Harbour", cityRegion: null, after: null })).items).toEqual([]);
  expect(await found({})).toEqual([]);
  expect(await readChurchListing(f.db, pastor, church)).toMatchObject({ state: "off", kind: "ministry_nonprofit", publicVenues: false, method: null, evidence: null });
});

it("gives the application role no way to the helpers", async () => {
  for (const fn of ["ministry_listing_kind(uuid)", "ministry_directory_card(uuid)", "ministry_directory_projection(uuid,text,jsonb,text[])", "ministry_listing_facts(uuid,text[],jsonb)"])
    expect((await f.admin.query("select has_function_privilege('harvest_app', $1, 'execute') as may", [`public.${fn}`])).rows[0].may).toBe(false);
});

it("takes listings made before it out of the church list when they are not a church's, emptying their approval", async () => {
  const old = await testDatabase({ migrationOwner: restricted, beforeMinistryListingMigration: async (admin) => {
    for (const [id, audience] of [["00000000-0000-4000-8000-0000000000a1", "church"], ["00000000-0000-4000-8000-0000000000a2", "evangelist_missionary"], ["00000000-0000-4000-8000-0000000000a3", "creator"]]) {
      await admin.query("insert into users (id, name, email) values ($1, 'Old', 'ml-old@example.invalid') on conflict do nothing", ["ml-old"]);
      await admin.query("insert into workspaces (tenant_id, name, audience, created_by) values ($1, 'Old', $2, 'ml-old')", [id, audience]);
      await admin.query("insert into church_directory_entries (tenant_id, opted_in, verified_at, verified_facts, public_venues_confirmed_at, claim_method, claim_evidence) values ($1, true, now(), '{\"name\":\"Old\",\"addresses\":[\"1 Old Road\"]}', now(), 'manual', 'Old words')", [id]);
    }
  } });
  try {
    const { rows } = await old.admin.query("select kind, opted_in, verified_at is null as emptied, verified_facts is null as facts_gone, claim_evidence is null as words_gone from church_directory_entries order by tenant_id");
    expect(rows).toEqual([{ kind: "church", opted_in: true, emptied: false, facts_gone: false, words_gone: false },
      { kind: "evangelist_missionary", opted_in: false, emptied: true, facts_gone: true, words_gone: true }, { kind: "church", opted_in: false, emptied: true, facts_gone: true, words_gone: true }]);
  } finally { await old.close(); }
}, 120_000);
});
