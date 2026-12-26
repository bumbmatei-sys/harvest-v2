import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { directoryChurch, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { churchPage } from "../../src/server/home-church";
import { publicMinistryProfile, saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

// Pastor's name and services with a day, time and name (0284): shown only when public, kept when a save leaves them out.
const staff = "cd-staff", owner = "cd-owner", person = "cd-person";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, version = 0;
const services = [{ day: 7, time: "10:00", name: "Morning service" }, { day: 3, time: "19:30", name: "Prayer evening" }];
const hall = { name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" as const, serviceTimes: ["Sundays at ten"] };
const side = { name: "Side room", address1: "2 Example Road", city: "Exampleton", country: "Testland", primary: false, visibility: "staff" as const, services: [{ day: 1, time: "08:00", name: "Staff only hour" }] };

const save = async (body: Record<string, unknown>) => { version = (await saveMinistryProfile(f.db, owner, tenant, { version, ...body })).version; };
const locationIds = async () => (await f.admin.query("select id, name from ministry_locations where tenant_id = $1 order by name", [tenant])).rows as { id: string; name: string }[];
const views = async () => ({ card: await directoryChurch(f.db, tenant), page: (await churchPage(f.db, person, tenant)).church, profile: await publicMinistryProfile(f.db, tenant) });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, owner, person].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  tenant = (await createWorkspace(f.db, owner, "Details Church", "church")).tenantId;
  await save({ published: true, fields: { name: { value: "Details Church", visibility: "public" }, pastor: { value: "Pastor Sample", visibility: "public" } }, locations: [{ ...hall, services }, side] });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  await staffVerifyChurch(f.db, staff, tenant, { verified: true });
}, 240_000);
afterAll(async () => { await f?.close(); });

it("shows the pastor and the services of public venues on the card, the church page and the public profile", async () => {
  const seen = await views();
  for (const view of [seen.card, seen.page, seen.profile]) {
    expect(view?.fields.pastor).toBe("Pastor Sample");
    expect(view?.locations).toHaveLength(1);
    expect(view?.locations[0]).toMatchObject({ services, serviceTimes: ["Sundays at ten"] });
  }
  expect(JSON.stringify(seen)).not.toContain("Staff only hour");
  expect(seen.page.hasCover).toBe(false);
  expect(seen.page.timeZone).toBe("UTC");
});

it("gives the page the public pin for directions, and none while it waits to be checked", async () => {
  await f.admin.query("update ministry_locations set latitude = 10.5, longitude = 20.25 where tenant_id = $1", [tenant]);
  const pins = async () => (await churchPage(f.db, person, tenant)).church.locations.map(({ latitude, longitude }) => [latitude, longitude]);
  expect(await pins()).toEqual([[10.5, 20.25]]);
  await f.admin.query("update ministry_locations set pin_check = true where tenant_id = $1", [tenant]);
  expect(await pins()).toEqual([[null, null]]);
});

it("keeps stored services when a save leaves them out", async () => {
  const [first, second] = await locationIds();
  await save({ locations: [{ ...hall, id: first.id }, { ...side, id: second.id, services: undefined }] });
  const { rows } = await f.admin.query("select name, services from ministry_locations where tenant_id = $1 order by name", [tenant]);
  expect(rows).toEqual([{ name: "Hall", services }, { name: "Side room", services: side.services }]);
});

it.each(["members", "staff"] as const)("keeps a pastor's name marked %s off every public view", async (visibility) => {
  await save({ fields: { pastor: { value: "Pastor Sample", visibility } } });
  const seen = await views();
  expect(JSON.stringify([seen.card?.fields, seen.page.fields])).not.toContain("Pastor Sample");
});

it("refuses a day, time or name it cannot show, and more than twenty services", async () => {
  const [first] = await locationIds();
  for (const bad of [{ day: 0, time: "10:00", name: "x" }, { day: 1, time: "25:00", name: "x" }, { day: 1, time: "10:00", name: " " }])
    await expect(save({ locations: [{ ...hall, id: first.id, services: [bad] }] })).rejects.toThrow();
  await expect(save({ locations: [{ ...hall, id: first.id, services: Array.from({ length: 21 }, () => services[0]) }] })).rejects.toThrow();
  await expect(f.admin.query("update ministry_locations set services = '{}' where tenant_id = $1", [tenant])).rejects.toThrow(/ministry_location_services/);
});
