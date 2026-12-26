import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async original => ({
  ...await original<typeof import("../../src/db/client")>(), getDb: () => f.db,
}));
import { sql } from "drizzle-orm";
import { GET as getOne } from "../../src/app/api/public/churches/[tenantId]/route";
import { POST as mapRoute } from "../../src/app/api/public/churches/map/route";
import { POST as nearbyRoute } from "../../src/app/api/public/churches/nearby/route";
import { users } from "../../src/db/schema";
import { churchMapMarks, directoryChurch, nearbyChurches, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

const staff = "nearby-staff";
let f: Awaited<ReturnType<typeof testDatabase>>;
const ids: Record<string, string> = {};
type Pin = [latitude: number, longitude: number] | null;
const world = { west: -180, south: -90, east: 180, north: 90 };

/** A synthetic church; every hidden kind keeps a pin right next to the visible ones, so a leak would show up first. */
async function church(key: string, venues: { pin: Pin; visibility?: "public" | "members" | "staff" }[],
  options: { optedIn?: boolean; verified?: boolean; published?: boolean; namePublic?: boolean } = {}) {
  const owner = `nearby-${key}`;
  await f.db.insert(users).values({ id: owner, name: owner, email: `${owner}@example.invalid` });
  const tenant = (await createWorkspace(f.db, owner, `Fixture ${key}`, "church")).tenantId;
  await saveMinistryProfile(f.db, owner, tenant, {
    version: 0, published: options.published ?? true,
    fields: { name: { value: `Fixture ${key}`, visibility: options.namePublic === false ? "staff" : "public" } },
    locations: venues.map(({ pin, visibility = "public" }, index) => ({
      name: `${key} venue ${index + 1}`, address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: index === 0, visibility,
      ...(pin ? { latitude: pin[0], longitude: pin[1] } : {}),
    })),
  });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  if (options.verified !== false) await staffVerifyChurch(f.db, staff, tenant, { verified: true });
  if (options.optedIn === false) await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: false });
  ids[key] = tenant;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values({ id: staff, name: staff, email: `${staff}@example.invalid` });
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  await church("near", [{ pin: [10, 10.01] }]);
  await church("campus", [{ pin: [40, 40] }, { pin: [10, 10.5] }, { pin: [10, 10], visibility: "staff" }]);
  await church("unpinned", [{ pin: null }]);
  await church("unverified", [{ pin: [10, 10] }], { verified: false });
  await church("optedout", [{ pin: [10, 10] }], { optedIn: false });
  await church("draft", [{ pin: [10, 10] }], { published: false });
  await church("nameless", [{ pin: [10, 10] }], { published: false, namePublic: false });
  await church("private", [{ pin: [10, 10], visibility: "members" }]);
  await church("west", [{ pin: [0, 179.9] }]);
  await church("east", [{ pin: [0, -179.9] }]);
  await church("polar", [{ pin: [89.5, -100] }]);
}, 240_000);
afterAll(async () => { await f?.close(); });

const names = (result: { items: { name: string }[] }) => result.items.map(item => item.name.replace("Fixture ", ""));
const near = (latitude: number, longitude: number, radiusKm: number) => nearbyChurches(f.db, { point: { latitude, longitude }, radiusKm });

it("orders by the nearest public venue with a straight-line distance", async () => {
  const result = await near(10, 10, 100);
  expect(names(result)).toEqual(["near", "campus"]);
  expect(result.items.map(item => item.distanceKm)).toEqual([1.1, 54.8]);
  // A campus is listed once, with its public venues and their pins; the staff-only one at the visitor's feet never counts.
  expect(result.items[1].locations.map(venue => venue.name)).toEqual(["campus venue 1", "campus venue 2"]);
  expect(result.items[1].locations[1]).toMatchObject({ latitude: 10, longitude: 10.5 });
  expect(JSON.stringify(result)).not.toContain("campus venue 3");
  expect(names(await near(10, 10, 5))).toEqual(["near"]);
});

it("never returns a hidden, unverified, unpublished or unpinned church by any door", async () => {
  const hidden = ["unverified", "optedout", "draft", "nameless", "private"];
  const listed = names(await nearbyChurches(f.db, { area: world }));
  expect(listed.sort()).toEqual(["campus", "east", "near", "polar", "west"]);
  const marks = await churchMapMarks(f.db, { area: world });
  expect(marks.points).toHaveLength(6);
  expect(marks.clusters).toEqual([]);
  for (const key of hidden) {
    expect(JSON.stringify(marks)).not.toContain(ids[key]);
    // A member-only venue keeps the church listed by name (the plain search), but its place is never given out.
    if (key !== "private") await expect(directoryChurch(f.db, ids[key])).rejects.toMatchObject({ status: 404 });
  }
  expect(await directoryChurch(f.db, ids.private)).toMatchObject({ locations: [] });
  expect(await directoryChurch(f.db, ids.unpinned)).toMatchObject({ locations: [{ latitude: null, longitude: null }] });
  for (const guess of [ids.near.replace(/^./, ids.near.startsWith("0") ? "1" : "0"), "not-a-uuid"]) await expect(directoryChurch(f.db, guess)).rejects.toMatchObject({ status: 404 });
  expect(names(await nearbyChurches(f.db, { area: world, name: "unverified" }))).toEqual([]);
});

it("crosses the date line and reaches over the pole", async () => {
  expect(names(await near(0, 179.99, 50))).toEqual(["west", "east"]);
  expect(names(await near(0, -179.99, 50))).toEqual(["east", "west"]);
  const across = { west: 179, south: -1, east: -179, north: 1 };
  expect(names(await nearbyChurches(f.db, { area: across })).sort()).toEqual(["east", "west"]);
  expect((await churchMapMarks(f.db, { area: across })).points).toHaveLength(2);
  // 112 km over the pole from a church on the far side of it.
  expect(names(await near(89.5, 80, 150))).toEqual(["polar"]);
});

it("validates the question and takes the position only in the body", async () => {
  for (const bad of [{}, { radiusKm: 5 }, { point: { latitude: 0, longitude: 0 } }, { point: { latitude: 91, longitude: 0 }, radiusKm: 5 },
    { area: { west: 0, south: 5, east: 1, north: 4 } }, { point: { latitude: 0, longitude: 0 }, radiusKm: 30_000 }, { area: world, extra: 1 }]) {
    await expect(nearbyChurches(f.db, bad)).rejects.toThrow();
  }
  const log = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
  const send = (route: typeof nearbyRoute, body: unknown) => route(new Request("https://app.example.invalid/api/public/churches/nearby", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  const found = await send(nearbyRoute, { point: { latitude: 10.000123, longitude: 10.000456 }, radiusKm: 100 });
  expect([found.status, found.headers.get("cache-control")]).toEqual([200, "no-store"]);
  expect(await found.text()).not.toContain("10.000123");
  expect((await send(mapRoute, { area: world })).status).toBe(200);
  expect((await send(nearbyRoute, "{\"point\":{\"latitude\":10.000123")).status).toBe(400);
  for (const spy of log) { expect(JSON.stringify(spy.mock.calls)).not.toContain("10.000123"); spy.mockRestore(); }
  const huge = { point: { latitude: 10, longitude: 10 }, radiusKm: 100, name: "x".repeat(4000) };
  expect((await send(nearbyRoute, huge)).status).toBe(413);
  expect((await send(mapRoute, { area: world, name: "x".repeat(4000) })).status).toBe(413);
  // Nothing about the question is kept in the database.
  const stored = await f.admin.query("select count(*)::int as n from rate_limits where key like '%10.000%'");
  expect(stored.rows[0].n).toBe(0);
  expect((await getOne(new Request("https://app.example.invalid/"), { params: Promise.resolve({ tenantId: ids.unverified }) })).status).toBe(404);
});

it("stops showing a pin while it waits for its owner to check it", async () => {
  await f.admin.query("update ministry_locations set address1 = '2 Moved Road' where tenant_id = $1 and visibility = 'public'", [ids.near]);
  expect(names(await nearbyChurches(f.db, { area: world }))).not.toContain("near");
  expect(JSON.stringify(await churchMapMarks(f.db, { area: world }))).not.toContain(ids.near);
  expect(await directoryChurch(f.db, ids.near)).toMatchObject({ locations: [{ latitude: null, longitude: null }] });
  await f.admin.query("update ministry_locations set pin_check = false where tenant_id = $1", [ids.near]);
  expect(names(await nearbyChurches(f.db, { area: world }))).toContain("near");
});

it("is closed in production", async () => {
  vi.stubEnv("HARVEST_ENV", "production");
  const post = () => new Request("https://app.example.invalid/x", { method: "POST", body: "{}" });
  expect((await nearbyRoute(post())).status).toBe(404);
  expect((await mapRoute(post())).status).toBe(404);
  expect((await getOne(new Request("https://app.example.invalid/"), { params: Promise.resolve({ tenantId: ids.near }) })).status).toBe(404);
  vi.unstubAllEnvs();
});

it("keeps the card function private and lets the app role read nothing directly", async () => {
  await expect(f.db.execute(sql`select public.church_directory_card(${ids.near}::uuid)`)).rejects.toMatchObject({ cause: { code: "42501" } });
});

it("pages through the nearest and turns a crowded area into counted clusters", async () => {
  // 230 more pins from one listed church per 30 venues: enough for clusters. Seeded directly, as synthetic rows.
  for (let index = 0; index < 22; index += 1) await church(`many${index}`, [{ pin: [-30 - index * 0.01, 25] }]);
  const first = await nearbyChurches(f.db, { point: { latitude: -30, longitude: 25 }, radiusKm: 1000 });
  expect(first.items).toHaveLength(20);
  const second = await nearbyChurches(f.db, { point: { latitude: -30, longitude: 25 }, radiusKm: 1000, after: first.next! });
  expect(second.items).toHaveLength(2);
  expect(second.next).toBeNull();
  expect(new Set([...names(first), ...names(second)]).size).toBe(22);
  await f.admin.query(`insert into ministry_locations (tenant_id, name, address1, city, country, visibility, latitude, longitude)
    select tenant, 'Extra ' || n, '1 Example Road', 'Exampleton', 'Testland', 'public', -30 - n * 0.001, 25 + n * 0.001
    from unnest($1::uuid[]) as tenant, generate_series(1, 30) as n`, [[ids.many0, ids.many1, ids.many2, ids.many3, ids.many4, ids.many5, ids.unverified]]);
  const crowded = await churchMapMarks(f.db, { area: world });
  expect(crowded.points).toEqual([]);
  // Every listed venue is counted once; the unverified church's thirty are not.
  expect(crowded.clusters.reduce((sum, cluster) => sum + cluster.count, 0)).toBe(6 + 22 + 6 * 30);
}, 240_000);

it("narrows the nearby list and the map by denomination and by the day a service is held, from closed lists only", async () => {
  await f.admin.query("insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1,'tradition','\"Baptist\"','public'), ($2,'tradition','\"Baptist\"','staff')", [ids.near, ids.campus]);
  await f.admin.query(`update ministry_locations set services = '[{"day":7,"time":"10:00","name":"Morning"}]' where tenant_id = $1 and visibility = 'public'`, [ids.near]);
  await f.admin.query(`update ministry_locations set services = '[{"day":3,"time":"19:00","name":"Midweek"}]' where tenant_id = $1 and visibility = 'staff'`, [ids.campus]);
  const list = async (narrowed: object) => names(await nearbyChurches(f.db, { area: world, ...narrowed }));
  expect(await list({ denomination: "Baptist" })).toEqual(["near"]);
  expect(await list({ serviceDay: 7 })).toEqual(["near"]);
  expect(await list({ denomination: "Lutheran" })).toEqual([]);
  // A service at a place only staff see narrows nothing in.
  expect(await list({ serviceDay: 3 })).toEqual([]);
  const marks = await churchMapMarks(f.db, { area: world, denomination: "Baptist", serviceDay: 7 });
  expect(marks.points.map(point => point.ministryId)).toEqual([ids.near]);
  expect((await churchMapMarks(f.db, { area: world, serviceDay: 1 })).points).toEqual([]);
  await expect(nearbyChurches(f.db, { area: world, denomination: "Anything else" })).rejects.toThrow();
  await expect(churchMapMarks(f.db, { area: world, serviceDay: 8 })).rejects.toThrow();
});

it("narrows by a language and by every chosen kind of access, from what the church made public", async () => {
  await f.admin.query(`insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1,'languages','["en","ro"]','public'), ($1,'accessibility','["step_free","parking"]','public'), ($2,'languages','["ro"]','staff')`, [ids.near, ids.campus]);
  const list = async (narrowed: object) => names(await nearbyChurches(f.db, { area: world, ...narrowed }));
  expect(await list({ language: "ro" })).toEqual(["near"]);
  expect(await list({ accessibility: ["step_free"] })).toEqual(["near"]);
  expect(await list({ accessibility: ["step_free", "parking"] })).toEqual(["near"]);
  expect(await list({ accessibility: ["step_free", "hearing_support"] })).toEqual([]);
  expect((await churchMapMarks(f.db, { area: world, language: "en", accessibility: ["parking"] })).points.map(point => point.ministryId)).toEqual([ids.near]);
  expect((await directoryChurch(f.db, ids.near)).fields).toMatchObject({ languages: ["en", "ro"], accessibility: ["step_free", "parking"] });
  expect((await directoryChurch(f.db, ids.campus)).fields).not.toHaveProperty("languages");
  await expect(nearbyChurches(f.db, { area: world, language: "klingon" })).rejects.toThrow();
  await expect(churchMapMarks(f.db, { area: world, accessibility: ["pool"] })).rejects.toThrow();
});
