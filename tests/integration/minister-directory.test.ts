import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { blankMinisterProfile, dayAfter, type MinisterProfileInput } from "../../src/lib/minister-profile";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { directoryMinister, ministerPhoto, reportMinister, searchMinisters, shortlistMinister, type Viewer } from "../../src/server/minister-directory";
import { removeMinisterProfile, saveMinisterProfile } from "../../src/server/minister-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { staffDecideMinister, staffMinisterReports } from "../../src/server/platform/minister-directory";
import { withUser } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

const staff = "md-staff", person = "md-person", pastor = "md-pastor", member = "md-member", viewer = "md-viewer", other = "md-other", looker = "md-looker";
const today = new Date().toISOString().slice(0, 10);
let f: Awaited<ReturnType<typeof testDatabase>>;
let church: string, unverified: string, nonprofit: string;
const ids: Record<string, string> = {};
const listing = (name: string, extra: Partial<MinisterProfileInput> = {}): MinisterProfileInput => ({ ...blankMinisterProfile(name), roles: ["teacher"], adult: true,
  visibility: "public", availability: "available", availableUntil: dayAfter(today, 30), ...extra });

async function add(key: string, input: MinisterProfileInput) {
  const user = `md-${key}`;
  await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid` }).onConflictDoNothing();
  ids[key] = (await saveMinisterProfile(f.db, user, input)).profile.id;
}
async function ministry(owner: string, audience: "church" | "ministry_nonprofit", verified: boolean) {
  const tenant = (await createWorkspace(f.db, owner, `Fixture ${owner}`, audience)).tenantId;
  await saveMinistryProfile(f.db, owner, tenant, { version: 0, published: true, fields: { name: { value: `Fixture ${owner}`, visibility: "public" } } });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  if (verified) await staffVerifyChurch(f.db, staff, tenant, { verified: true });
  return tenant;
}
const names = async (who: Viewer, filters: Record<string, string> = {}) => (await searchMinisters(f.db, who, filters)).items.map((item) => item.displayName);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, pastor, member, viewer, other, looker].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  church = await ministry(pastor, "church", true);
  unverified = await ministry(other, "church", false);
  nonprofit = await ministry(viewer, "ministry_nonprofit", true);
  await putMember(f.db, pastor, church, `${member}@example.invalid`, "member");
  await putMember(f.db, pastor, church, `${looker}@example.invalid`, "viewer");
  await add("public", listing("Public Person", { languages: ["ro"], skills: ["Youth work"], country: "RO", region: "North", travel: true, denomination: "Baptist" }));
  await add("churchonly", listing("Church Only", { visibility: "churches", online: true }));
  await add("hidden", listing("Hidden Person", { visibility: "hidden" }));
  await add("paused", listing("Paused Person", { paused: true }));
  await add("stale", listing("Stale Date"));
  await f.admin.query("update minister_profiles set available_until = current_date - 1 where id = $1", [ids.stale]);
}, 240_000);
afterAll(async () => { await f?.close(); });

const anyone = { userId: person };

it("shows churches-only profiles to a verified church alone, and hidden or paused ones to nobody", async () => {
  await f.db.insert(users).values({ id: person, name: person, email: `${person}@example.invalid` });
  expect(await names(anyone)).toEqual(["Public Person", "Stale Date"]);
  for (const who of [{ userId: pastor, tenantId: church }, { userId: member, tenantId: church }]) expect(await names(who)).toEqual(["Church Only", "Public Person", "Stale Date"]);
  // Calling itself a church is not enough, and a verified ministry that is not a church is not one.
  for (const who of [{ userId: other, tenantId: unverified }, { userId: viewer, tenantId: nonprofit }]) expect(await names(who)).toEqual(["Public Person", "Stale Date"]);
  // A verified church that is no longer listed (opted out, or its page unpublished) sees public profiles only.
  for (const [off, on] of [["update church_directory_entries set opted_in = false where tenant_id = $1", "update church_directory_entries set opted_in = true where tenant_id = $1"],
    ["update ministry_profiles set published = false where tenant_id = $1", "update ministry_profiles set published = true where tenant_id = $1"]]) {
    await f.admin.query(off, [church]);
    expect(await names({ userId: pastor, tenantId: church })).toEqual(["Public Person", "Stale Date"]);
    await f.admin.query(on, [church]);
  }
  // Another ministry's id buys nothing.
  await expect(searchMinisters(f.db, { userId: other, tenantId: church }, {})).rejects.toMatchObject({ status: 403 });
  const injected = await withUser(f.db, other, (tx) => tx.execute<{ v: unknown }>(sql`select public.minister_search(${church}::uuid, '{}'::jsonb, null, null) as v`));
  expect(injected.rows[0].v).toBeNull();
});

it("answers a guessed id of a hidden, paused or churches-only profile like an unknown one, in every door", async () => {
  for (const key of ["hidden", "paused", "churchonly"]) {
    await expect(directoryMinister(f.db, anyone, ids[key])).rejects.toMatchObject({ status: 404 });
    await expect(ministerPhoto(f.db, anyone, ids[key])).rejects.toMatchObject({ status: 404 });
    await expect(reportMinister(f.db, anyone, ids[key], { reason: "other" })).rejects.toMatchObject({ status: 404 });
    await expect(shortlistMinister(f.db, { userId: viewer, tenantId: nonprofit }, ids[key], { shortlisted: true })).rejects.toMatchObject({ status: 404 });
  }
  await expect(directoryMinister(f.db, anyone, "not-a-uuid")).rejects.toMatchObject({ status: 404 });
  await expect(directoryMinister(f.db, { userId: pastor, tenantId: church }, ids.hidden)).rejects.toMatchObject({ status: 404 });
});

it("returns only public-safe fields and no passed date", async () => {
  const [first] = (await searchMinisters(f.db, anyone, { name: "public" })).items;
  expect(Object.keys(first).sort()).toEqual(["about", "availability", "availableUntil", "country", "denomination", "denominationOther", "displayName", "experience", "hasPhoto", "id", "languages", "online", "region", "roles", "shortlisted", "skills", "terms", "travel"]);
  expect(JSON.stringify(first)).not.toMatch(/md-|example\.invalid/);
  expect(await directoryMinister(f.db, anyone, ids.stale)).toMatchObject({ availability: null, availableUntil: null });
});

it("filters by what people wrote, and pages by name", async () => {
  const who = { userId: pastor, tenantId: church };
  for (const filters of <Record<string, string>[]>[{ language: "ro" }, { skill: "youth" }, { country: "RO" }, { region: "nor" }, { travel: "1" }, { denomination: "Baptist" }]) expect(await names(who, filters)).toEqual(["Public Person"]);
  expect(await names(who, { online: "1" })).toEqual(["Church Only"]);
  expect(await names(who, { available: "1" })).toEqual(["Church Only", "Public Person"]);
  expect(await names(who, { role: "musician" })).toEqual([]);
  await expect(searchMinisters(f.db, who, { sort: "rating" })).rejects.toThrow();
  const next = await searchMinisters(f.db, who, { after: ids.churchonly, afterName: "Church Only" });
  expect(next.items.map((item) => item.displayName)).toEqual(["Public Person", "Stale Date"]);
});

it("keeps each ministry's shortlist private and drops a profile that hides", async () => {
  const mine = { userId: pastor, tenantId: church };
  await shortlistMinister(f.db, mine, ids.churchonly, { shortlisted: true });
  await shortlistMinister(f.db, mine, ids.public, { shortlisted: true });
  expect(await names(mine, { shortlisted: "1" })).toEqual(["Church Only", "Public Person"]);
  expect(await names({ userId: viewer, tenantId: nonprofit }, { shortlisted: "1" })).toEqual([]);
  await expect(withUser(f.db, pastor, (tx) => tx.execute(sql`select * from minister_shortlists`))).rejects.toMatchObject({ cause: { code: "42501" } });
  await saveMinisterProfile(f.db, "md-churchonly", listing("Church Only", { visibility: "hidden" }));
  expect(await names(mine, { shortlisted: "1" })).toEqual(["Public Person"]);
  await shortlistMinister(f.db, mine, ids.churchonly, { shortlisted: false });
  await saveMinisterProfile(f.db, "md-churchonly", listing("Church Only", { visibility: "churches" }));
  expect(await names(mine, { shortlisted: "1" })).toEqual(["Public Person"]);
});

it("refuses a viewer role a change to the shortlist, in the app and in the database", async () => {
  for (const on of [false, true]) {
    const tried = await withUser(f.db, looker, (tx) => tx.execute<{ ok: boolean }>(sql`select public.minister_shortlist_set(${church}::uuid, ${ids.public}::uuid, ${on}) as ok`));
    expect(tried.rows[0].ok).toBe(false);
  }
  await expect(shortlistMinister(f.db, { userId: looker, tenantId: church }, ids.stale, { shortlisted: true })).rejects.toMatchObject({ status: 403 });
});

it("keeps a reported profile until staff decide: removing it only empties and hides it", async () => {
  await add("reported", listing("Reported Person"));
  await reportMinister(f.db, anyone, ids.reported, { reason: "false_information" });
  await removeMinisterProfile(f.db, "md-reported");
  const rows = (await f.admin.query("select display_name, visibility from minister_profiles where id = $1", [ids.reported])).rows;
  expect(rows).toEqual([{ display_name: "", visibility: "hidden" }]);
  expect((await f.admin.query("select count(*)::int as n from minister_reports where minister_id = $1", [ids.reported])).rows[0].n).toBe(1);
  // Once staff have decided, removing really removes.
  await staffDecideMinister(f.db, staff, ids.reported, { suspended: false });
  await removeMinisterProfile(f.db, "md-reported");
  expect((await f.admin.query("select count(*)::int as n from minister_profiles where id = $1", [ids.reported])).rows[0].n).toBe(0);
});

it("takes reports once each, and lets only staff take a profile down", async () => {
  await reportMinister(f.db, anyone, ids.public, { reason: "impersonation", note: "Not them" });
  await reportMinister(f.db, anyone, ids.public, { reason: "other" });
  await expect(staffMinisterReports(f.db, pastor)).rejects.toMatchObject({ status: 404 });
  await expect(staffDecideMinister(f.db, pastor, ids.public, { suspended: true })).rejects.toMatchObject({ status: 404 });
  const queue = await staffMinisterReports(f.db, staff);
  expect(queue.items).toMatchObject([{ ministerId: ids.public, reason: "impersonation", note: "Not them", displayName: "Public Person", suspended: false }]);
  expect(JSON.stringify(queue)).not.toContain(person);
  await staffDecideMinister(f.db, staff, ids.public, { suspended: true });
  expect((await staffMinisterReports(f.db, staff)).items).toEqual([]);
  expect(await names(anyone)).toEqual(["Stale Date"]);
  await expect(directoryMinister(f.db, anyone, ids.public)).rejects.toMatchObject({ status: 404 });
  // The person cannot lift it by saving again.
  await saveMinisterProfile(f.db, "md-public", listing("Public Person"));
  expect(await names(anyone)).toEqual(["Stale Date"]);
  await staffDecideMinister(f.db, staff, ids.public, { suspended: false });
  expect(await names(anyone)).toEqual(["Public Person", "Stale Date"]);
});

it("exports a person's reports, removes them with the account, and retention drops old resolved ones", async () => {
  const exported = await withUser(f.db, person, (tx) => tx.execute<{ data: unknown }>(sql`select public.account_export() as data`));
  expect(JSON.stringify(exported.rows)).toContain("Not them");
  await reportMinister(f.db, { userId: member }, ids.public, { reason: "safety" });
  await shortlistMinister(f.db, { userId: member, tenantId: church }, ids.stale, { shortlisted: true });
  await f.admin.query("update minister_reports set resolved_at = now() - interval '181 days' where reporter_id = $1", [person]);
  await f.workerPool.query("select public.retention_run_rule('minister_reports')");
  expect((await f.admin.query("select reporter_id from minister_reports")).rows).toEqual([{ reporter_id: member }]);
  await withUser(f.db, member, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select count(*)::int as n from minister_reports")).rows[0].n).toBe(0);
  // The church keeps what it shortlisted; the person who added it is gone from the entry.
  expect((await f.admin.query("select added_by from minister_shortlists where tenant_id = $1 and minister_id = $2", [church, ids.stale])).rows).toEqual([{ added_by: null }]);
});

it("is closed in production", async () => {
  vi.stubEnv("HARVEST_ENV", "production");
  await expect(async () => searchMinisters(f.db, anyone, {})).rejects.toMatchObject({ status: 404 });
  vi.unstubAllEnvs();
});
