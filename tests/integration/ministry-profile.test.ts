import { putMember } from "@/server/workspaces";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async original => ({ ...await original<typeof import("../../src/db/client")>(), getDb: () => f.db }));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: () => ({ user: { id: owner } }) } }),
}));
import { PUT } from "../../src/app/api/workspaces/[tenantId]/profile/route";
import { readSiteAddresses, siteAddressScope } from "../../src/lib/site-address";
import { GET } from "../../src/app/api/public/ministries/[tenantId]/profile/route";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { callAs } from "../helpers/definer-call";
import { users } from "../../src/db/schema";
import { createWorkspace, updateWorkspaceName } from "../../src/server/workspaces";
import { ministryProfileImage, publicMinistryProfile, readMinistryDetails, readMinistryProfile, saveMinistryProfile, publicFacts } from "../../src/server/ministry-profile";
import { withTenant, withUser } from "../../src/server/tenancy";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

const owner = "profile-owner", admin = "profile-admin", member = "profile-member", outsider = "profile-outsider";
const miss = { status: 404 };
const location = { name: "Chapel", address1: "1 A & B #2", city: "München", country: "DE", primary: true, visibility: "public" };
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, other: string;
const ctx = () => ({ params: Promise.resolve({ tenantId: tenant }) });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, beforeMinistryDetailsMigration: async db => {
    await db.query(`
      insert into users(id,name,email) values ('header-owner','Header','header@example.invalid');
      insert into workspaces(name,created_by) values ('Header ministry','header-owner');
      insert into ministry_profiles(tenant_id) select tenant_id from workspaces where created_by='header-owner';
      insert into ministry_profile_fields(tenant_id,field,value,visibility)
        select tenant_id,field,value,visibility from workspaces cross join (values
          ('name','"Old name"'::jsonb,'public'),('description','"Public text"'::jsonb,'public'),
          ('socialLinks','[{"label":"Facebook","url":"https://example.invalid/social"}]'::jsonb,'public'),
          ('cover',to_jsonb(gen_random_uuid()),'staff'),('logo',to_jsonb(gen_random_uuid()),'public')
        ) fields(field,value,visibility) where created_by='header-owner';
      insert into bio_pages(tenant_id,handle,draft,created_by)
        select tenant_id,'header-ministry','{"kind":"bio-v1","name":"Keep","bio":"","socials":[]}',created_by
        from workspaces where created_by='header-owner';
    `);
  } });
  await f.db.insert(users).values([owner, admin, member, outsider].map(id => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Profile tenant", "church")).tenantId;
  other = (await createWorkspace(f.db, outsider, "Outside tenant", "church")).tenantId;
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin'), ($1,$3,'member')", [tenant, admin, member]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("projects only published fields at each visibility and denies cross-ministry direct reads", async () => {
  await saveMinistryProfile(f.db, owner, tenant, { version: 0, fields: {
    name: { value: "Public name", visibility: "public" },
    website: { value: "https://ministry.example.invalid", visibility: "public" },
    email: { value: "private@example.invalid" },
    phone: { value: "+1 555 0100", visibility: "members" },
    tradition: { value: "Private tradition" },
  }, locations: [location, { ...location, primary: false, name: "Members' location", visibility: "members" },
    { ...location, primary: false, name: "Private location", visibility: "staff" }] });
  await expect(publicMinistryProfile(f.db, tenant)).rejects.toMatchObject(miss);
  await expect(readMinistryProfile(f.db, member, tenant)).rejects.toMatchObject(miss);
  await expect(saveMinistryProfile(f.db, admin, tenant, { version: 2, fields: {
    email: { value: "injected@example.invalid", visibility: "public" },
  } })).rejects.toMatchObject(miss);
  await saveMinistryProfile(f.db, admin, tenant, { version: 2, published: true });
  const response = await GET(new Request("https://app.example.invalid"), ctx());
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.fields).toEqual({ name: "Public name", website: "https://ministry.example.invalid" });
  expect(result.locations).toEqual([expect.objectContaining({ name: "Chapel", primary: true })]);
  expect(new URL(result.locations[0].mapsHref).searchParams.get("query")).toBe("1 A & B #2, München, DE");
  expect(result.locations[0].visibility).toBeUndefined();
  // Public by design: the function itself, asked by another ministry's owner, gives the published public fields and nothing else.
  const [{ data }] = await callAs<{ data: { fields: Record<string, unknown>; locations: Record<string, unknown>[] } }>(f.db, { user: outsider, ministry: other },
    sql`select public.ministry_public_profile(${tenant}::uuid, null) as data`);
  expect(Object.keys(data)).toEqual(["fields", "locations"]);
  expect(Object.keys(data.fields).sort()).toEqual(["name", "website"]);
  expect(data.locations).toHaveLength(1);
  for (const hidden of ["tenant_id", "visibility", "created_at", "latitude", "longitude", "pin_check"]) expect(data.locations[0]).not.toHaveProperty(hidden);
  const members = await readMinistryProfile(f.db, member, tenant);
  expect(members.fields).toEqual({ ...result.fields, phone: "+1 555 0100" });
  expect(members.locations).toHaveLength(2);
  expect((await readMinistryProfile(f.db, admin, tenant)).locations).toHaveLength(3);
  await expect(readMinistryProfile(f.db, outsider, tenant)).rejects.toMatchObject(miss);
  await expect(publicMinistryProfile(f.db, other)).rejects.toMatchObject(miss);
  await expect(saveMinistryProfile(f.db, member, tenant, { version: 3 })).rejects.toMatchObject(miss);
  const direct = await withUser(f.db, outsider, async tx => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenant}, true)`);
    return tx.execute(sql`select field from ministry_profile_fields`);
  });
  expect(direct.rows).toEqual([]);
  await expect(f.workerPool.query("select * from ministry_profiles")).rejects.toMatchObject({ code: "42501" });
});

it("validates the single primary location and switches it atomically", async () => {
  await expect(saveMinistryProfile(f.db, admin, tenant, { version: 3, locations: [location, location] })).rejects.toThrow();
  const existing = (await readMinistryProfile(f.db, owner, tenant)).locations.map(place => ({
    id: place.id, name: place.name, address1: place.address1, address2: place.address2,
    city: place.city, region: place.region, postalCode: place.postalCode, country: place.country,
    serviceTimes: place.serviceTimes, visibility: place.visibility, primary: place.name === "Members' location",
  }));
  await saveMinistryProfile(f.db, owner, tenant, { version: 3, locations: existing, fields: {
    email: { value: "published@example.invalid", visibility: "public" },
  } });
  expect((await readMinistryProfile(f.db, member, tenant)).locations[0]).toMatchObject({ name: "Members' location", primary: true });
  expect((await publicMinistryProfile(f.db, tenant)).fields.email).toBe("published@example.invalid");
});

it("audits a mixed profile save once, without recording values or logging refusals", async () => {
  const scope = (await createLegacyWorkspace(f.db, owner, "Profile audit", "church")).tenantId;
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'admin')", [scope, admin]);
  const { version } = await saveMinistryProfile(f.db, owner, scope, {
    version: 0, locations: [location, { ...location, name: "Secondary location", primary: false }],
  });
  const current = await readMinistryProfile(f.db, owner, scope);
  const locations = current.locations.map(place => {
    const { mapsHref, ...data } = place;
    expect(mapsHref).toBeTruthy();
    return data;
  });
  const primary = locations[0];
  const input = { version, fields: { email: { value: "audit-profile@example.invalid", visibility: "public" } },
    locations: [{ ...primary, address1: "Synthetic new address" }] };
  const events = () => f.admin.query("select actor_id, target_id, created_at, metadata from audit_logs where tenant_id = $1 and action = 'ministry.profile.save' and metadata->>'version' = $2", [scope, String(version + 1)]);
  await expect(saveMinistryProfile(f.db, admin, scope, input)).rejects.toMatchObject(miss);
  expect((await events()).rows).toEqual([]);
  await saveMinistryProfile(f.db, owner, scope, input);
  await expect(saveMinistryProfile(f.db, owner, scope, input)).rejects.toMatchObject({ status: 409 });
  expect((await events()).rows).toEqual([{
    actor_id: owner, target_id: scope, created_at: expect.any(Date),
    metadata: { version: version + 1, fields: ["email"], locations: expect.arrayContaining([
      { id: primary.id, action: "edit", fields: ["address1"] },
      ...locations.slice(1).map(place => ({ id: place.id, action: "remove" })),
    ]) },
  }]);
  const outside = await withTenant(f.db, outsider, other, "workspace:read", tx =>
    tx.execute(sql `select id from audit_logs where tenant_id = ${scope} and action = 'ministry.profile.save'`));
  expect(outside.rows).toEqual([]);
});

it("resolves only a visible ready image and never exposes its storage key in the profile", async () => {
  const insert = async (scope: string, who: string) => {
    const id = randomUUID();
    await f.admin.query("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'logo.png','image/png',10,repeat('a',64),'ready')",
      [id, scope, who, `workspaces/${scope}/files/${id}`]);
    return id;
  };
  const file = await insert(tenant, owner), foreign = await insert(other, outsider);
  await expect(saveMinistryProfile(f.db, owner, tenant, { version: 4, fields: { logo: { value: foreign } } })).rejects.toMatchObject(miss);
  await saveMinistryProfile(f.db, owner, tenant, { version: 4, fields: {
    cover: { value: file, visibility: "staff" }, logo: { value: file, visibility: "public" },
  } });
  expect((await publicMinistryProfile(f.db, tenant)).fields).toMatchObject({ logo: expect.stringContaining("/profile/images/logo") });
  expect((await publicMinistryProfile(f.db, tenant)).fields.cover).toBeUndefined();
  const signer = vi.fn(async () => "https://assets.example.invalid/signed");
  const storage = () => ({ presignDownload: signer, presignUpload: vi.fn(), inspect: vi.fn() });
  await expect(ministryProfileImage(f.db, storage, tenant, "logo")).resolves.toBe("https://assets.example.invalid/signed");
  await expect(ministryProfileImage(f.db, storage, tenant, "cover")).rejects.toMatchObject(miss);
  await expect(ministryProfileImage(f.db, storage, tenant, "cover", member)).rejects.toMatchObject(miss);
  await expect(ministryProfileImage(f.db, storage, tenant, "cover", admin)).resolves.toBe("https://assets.example.invalid/signed");
});

it("keeps unchanged location rows, removes missing IDs and inserts new locations under the page version", async () => {
  const scope = (await createLegacyWorkspace(f.db, owner, "Location reconciliation", "church")).tenantId;
  const firstSave = await saveMinistryProfile(f.db, owner, scope, { version: 0, locations: [
    location, { ...location, name: "Keep", primary: false }, { ...location, name: "Remove", primary: false },
  ] });
  const rows = async () => (await f.admin.query(
    "select id, name, created_at, xmin::text as revision from ministry_locations where tenant_id = $1 order by name", [scope],
  )).rows;
  const [primary, retained, removed] = await rows();
  const update = { version: firstSave.version, locations: [
    { ...location, id: primary.id, primary: false },
    { ...location, id: retained.id, name: "Keep", primary: false },
    { ...location, name: "New primary" },
  ] };
  await saveMinistryProfile(f.db, owner, scope, update);
  const [demoted, unchanged, added] = await rows();
  expect(demoted).toMatchObject({ id: primary.id, created_at: primary.created_at });
  expect(unchanged).toEqual(retained);
  expect(added).toMatchObject({ name: "New primary", created_at: expect.any(Date) });
  expect([primary.id, retained.id, removed.id]).not.toContain(added.id);

  const origin = "https://app.example.invalid";
  const response = await siteAddressScope.run(readSiteAddresses({ BETTER_AUTH_URL: origin }), () => PUT(
    new Request(origin, { method: "PUT", headers: { origin }, body: JSON.stringify(update) }),
    { params: Promise.resolve({ tenantId: scope }) },
  ));
  expect(response.status).toBe(409);
  expect(await rows()).toEqual([demoted, unchanged, added]);
});

it("saves public details with private-by-default contacts and independent owner switches", async () => {
  const { readMinistryDetails } = await import("../../src/server/ministry-profile");
  const current = await readMinistryDetails(f.db, owner, tenant);
  const email = { value: "details@example.invalid" };
  const phone = { value: "5550000" };
  await expect(saveMinistryProfile(f.db, admin, tenant, { version: current.version, details: { phone } })).rejects.toMatchObject(miss);
  await expect(saveMinistryProfile(f.db, owner, tenant, { version: current.version, details: { denomination: "Unknown" } })).rejects.toThrow();
  const saved = await saveMinistryProfile(f.db, owner, tenant, {
    version: current.version, details: { denomination: "Baptist", email, phone: { ...phone, showOnPublicPage: true } },
  });
  expect((await readMinistryDetails(f.db, owner, tenant)).details).toMatchObject({
    denomination: "Baptist", email: { ...email, showOnPublicPage: false }, phone: { ...phone, showOnPublicPage: true },
  });
  expect((await readMinistryDetails(f.db, admin, tenant)).details).not.toHaveProperty("email");
  await expect(saveMinistryProfile(f.db, admin, tenant, { version: saved.version, details: { phone: null } })).rejects.toMatchObject(miss);
});

it("fills empty draft facts once without overwriting a name or copying staff media", async () => {
  const { rows } = await f.admin.query("select draft,profile_logo_id,profile_cover_id from bio_pages where handle='header-ministry'");
  expect(rows).toMatchObject([{ draft: { name: "Keep", bio: "Public text",
    socials: [{ network: "facebook", url: "https://example.invalid/social" }] },
    profile_logo_id: expect.any(String), profile_cover_id: null }]);
});

it("tells the page editor which facts are not on the public page, so hidden stays visibly hidden", async () => {
  const creator = "hidden-owner";
  await f.db.insert(users).values({ id: creator, name: creator, email: `${creator}@example.invalid`, emailVerified: true });
  const ministry = (await createWorkspace(f.db, creator, "Hidden facts ministry", "church")).tenantId;
  await saveMinistryProfile(f.db, creator, ministry, { version: 0, fields: {
    website: { value: "https://ministry.example.invalid", visibility: "public" }, description: { value: "Old staff text" },
    email: { value: "private@example.invalid" },
  }, locations: [location, { ...location, primary: false, name: "Staff place", visibility: "staff" }] });
  const read = await readMinistryDetails(f.db, creator, ministry);
  const staffPlace = (read.details.locations as { id: string; name: string }[]).find((place) => place.name === "Staff place")!;
  expect(read.hidden.sort()).toEqual(["description", `location:${staffPlace.id}`]);
  expect(read.details).toMatchObject({ email: { showOnPublicPage: false } });
});

it("shows an admin's preview the public contacts and never a hidden one", async () => {
  const creator = "public-contacts-owner", helper = "public-contacts-admin";
  for (const id of [creator, helper]) await f.db.insert(users).values({ id, name: id, email: `${id}@example.invalid`, emailVerified: true });
  const ministry = (await createWorkspace(f.db, creator, "Public contacts ministry", "church")).tenantId;
  await putMember(f.db, creator, ministry, `${helper}@example.invalid`, "admin");
  await saveMinistryProfile(f.db, creator, ministry, { version: 0, fields: { email: { value: "public@example.invalid", visibility: "public" }, phone: { value: "+44 1522 000000", visibility: "staff" } },
    locations: [{ ...location, services: [{ day: 7, time: "10:00", name: "Sunday service" }] }] });
  const read = await readMinistryDetails(f.db, helper, ministry);
  expect(read.details).not.toHaveProperty("email");
  const facts = publicFacts(read);
  expect(facts).toMatchObject({ email: "public@example.invalid", locations: [{ services: [{ day: 7, time: "10:00", name: "Sunday service" }] }] });
  expect(facts.phone).toBeUndefined();
});

it("sends an admin no contacts or hidden facts, and says which of the two reads it is", async () => {
  const read = await readMinistryDetails(f.db, admin, tenant);
  expect(read.canEditContacts).toBe(false);
  expect(read.details).not.toHaveProperty("email");
  expect(read.details).not.toHaveProperty("phone");
  expect(read.hidden).toEqual([]);
});

it("refuses a page editor opened before the ministry was renamed, so the old name is not put back", async () => {
  const before = await readMinistryProfile(f.db, owner, tenant) as { version: number };
  // The public name follows a rename only while it is the ministry's own name.
  const current = (await f.admin.query("select name from workspaces where tenant_id=$1", [tenant])).rows[0].name as string;
  const saved = await saveMinistryProfile(f.db, owner, tenant, { version: before.version, fields: { name: { value: current, visibility: "public" } } }) as { version: number };
  expect(await updateWorkspaceName(f.db, admin, tenant, { name: "New public name" })).toEqual({ name: "New public name", profileVersion: { before: saved.version, after: saved.version + 1 } });
  // The editor still holds what it loaded and sends every field, the old name with it.
  await expect(saveMinistryProfile(f.db, owner, tenant, { version: saved.version, fields: { name: { value: current, visibility: "public" } } })).rejects.toMatchObject({ status: 409 });
  expect((await readMinistryProfile(f.db, owner, tenant) as { fields: { name?: string } }).fields.name).toBe("New public name");
});
