import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { bioReservedHandles, emptyBioDefinition } from "../../src/lib/link-in-bio";
import { blankMinisterProfile } from "../../src/lib/minister-profile";
import { saveBlogSettings, getBlog } from "../../src/server/blog";
import { claimChurchListing, searchChurchDirectory, setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { checkBioHandle, getBioPage, getPublicBio, lookupPublicBio, ministryIdentity, peekBioHandle, saveBioDraft, setBioVisibility, transitionBioPage } from "../../src/server/link-in-bio";
import { removeMinisterProfile, saveMinisterProfile } from "../../src/server/minister-profile";
import { changeMemberAccess } from "../../src/server/access";
import { withTenant } from "../../src/server/tenancy";
import { putMember } from "../../src/server/workspaces";
import { bioIsUnlisted, getPersonAddress, publicPerson, setPersonAddress, setPersonWebPage } from "../../src/server/public-address";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

// U05: one namespace of public addresses, the Unlisted state, and a person's address. Synthetic data only.
vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const failed = (promise: Promise<unknown>) => promise.then(() => null, (e: { status?: number; details?: { reason?: string } }) => ({ status: e.status, reason: e.details?.reason }));
const rows = async (sql: string, values: unknown[] = []) => (await fixture.admin.query(sql, values)).rows;
const version = async (user: string, tenant: string) => (await getBioPage(db(), user, tenant)).version;
const rename = async (user: string, tenant: string, handle: string) =>
  saveBioDraft(db(), user, tenant, { version: await version(user, tenant), handle, definition: emptyBioDefinition("Synthetic Ministry") });
const listed = (over: Record<string, unknown> = {}) => ({ ...blankMinisterProfile("Sample Person"), visibility: "public" as const, adult: true, roles: ["teacher" as const], about: "Synthetic.", ...over });

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  people = await seedPeople(fixture, "addr");
  vi.stubEnv("DATABASE_URL", fixture.appURL);
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await fixture?.close(); });

describe("one namespace of public addresses", () => {
  it("registers a ministry's handle and follows a change made before publishing", async () => {
    await getBioPage(db(), people.owner, people.tenant);
    await rename(people.owner, people.tenant, "grace-house");
    expect(await rows("select handle, bio, blog from public_addresses where tenant_id=$1", [people.tenant])).toEqual([{ handle: "grace-house", bio: true, blog: false }]);
    expect((await peekBioHandle(db(), people.owner, people.tenant)).handle).toBe("grace-house");
  });

  it("refuses another ministry the same address, a look-alike of it and a name that could pass for Harvest", async () => {
    await getBioPage(db(), people.outsider, people.other);
    for (const handle of ["grace-house", "gracehouse", "grace-h0use", "gra-ce-house"]) {
      expect((await checkBioHandle(db(), people.outsider, people.other, handle)).problem).toBe("taken");
      expect(await failed(rename(people.outsider, people.other, handle))).toEqual({ status: 409, reason: "handle_taken" });
    }
    for (const handle of ["official", "0fficial", "harvest-support", "staff"]) expect((await checkBioHandle(db(), people.outsider, people.other, handle)).problem).toBe("taken");
    expect((await checkBioHandle(db(), people.outsider, people.other, "harvest-church")).available).toBe(true);
    // The owner may still move between spellings of their own address.
    await rename(people.owner, people.tenant, "gracehouse");
    await rename(people.owner, people.tenant, "grace-house");
  });

  it("refuses look-alikes of every word Harvest reserves", async () => {
    const variants = ["har-vest", "h-arvest", "supp0rt", "sup-port", "he-lp", "adm-in", "harvest-admin", "harvest-help", "l0gin",
      ...bioReservedHandles.filter((word) => word.length >= 4 && !word.includes("-")).map((word) => `${word.slice(0, 2)}-${word.slice(2)}`)];
    // Harvest's own names are refused inside a longer handle too.
    variants.push("harvests", "the-harvest", "theharvest", "theharvests", "my-harvestos", "harvestapp-ro", "the-harvest-support", "harvest-team-2", "harvest0s-news");
    for (const handle of variants) expect([handle, (await checkBioHandle(db(), people.outsider, people.other, handle)).available]).toEqual([handle, false]);
  });

  it("gives an address to the blog that shared it from before when the link in bio leaves it, and only the holder's own changes release it", async () => {
    await rename(people.owner, people.tenant, "shared-house");
    await fixture.admin.query("update public_addresses set shared_blog_tenant_id=$1 where handle='shared-house'", [people.other]);
    await rename(people.owner, people.tenant, "grace-house");
    expect(await rows("select tenant_id, bio, blog, shared_blog_tenant_id from public_addresses where handle='shared-house'"))
      .toEqual([{ tenant_id: people.other, bio: false, blog: true, shared_blog_tenant_id: null }]);
    await fixture.admin.query("delete from public_addresses where handle='shared-house'");
  });

  it("keeps a blog and a link in bio of different ministries apart, and lets one ministry share its own", async () => {
    await getBlog(db(), people.owner, people.tenant);
    const settings = (await getBlog(db(), people.outsider, people.other)).settings;
    expect(await failed(saveBlogSettings(db(), people.outsider, people.other, { version: settings.version, handle: "grace-house", title: "News", intro: null })))
      .toEqual({ status: 409, reason: "handle_taken" });
    expect(await rows("select bio, blog from public_addresses where handle='grace-house'")).toEqual([{ bio: true, blog: true }]);
    // A taken blog address is also closed to another ministry's link in bio.
    await saveBlogSettings(db(), people.outsider, people.other, { version: settings.version, handle: "river-notes", title: "News", intro: null });
    expect((await checkBioHandle(db(), people.owner, people.tenant, "river-notes")).problem).toBe("taken");
  });

  it("is written by the database only", async () => {
    const { sql } = await import("drizzle-orm");
    const { withUser } = await import("../../src/server/tenancy");
    for (const statement of [sql`select * from public_addresses`, sql`delete from public_addresses`, sql`select public.public_address_claim('taken-over', null, 'x', true, false)`])
      await expect(withUser(db(), people.owner, (tx) => tx.execute(statement))).rejects.toMatchObject({ cause: { code: "42501" } });
  });
});

describe("a ministry's identity", () => {
  const fact = (field: string, value: unknown, visibility = "public") => fixture.admin.query(
    `insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, $2, $3, $4)
     on conflict (tenant_id, field) do update set value = excluded.value, visibility = excluded.visibility`, [people.tenant, field, JSON.stringify(value), visibility]);
  const header = async (name: string) => saveBioDraft(db(), people.owner, people.tenant, { version: await version(people.owner, people.tenant), definition: emptyBioDefinition(name) });

  it("follows Settings where the page stores nothing, and lets the page override for itself", async () => {
    await fixture.admin.query("insert into ministry_profiles (tenant_id) values ($1) on conflict do nothing", [people.tenant]);
    await fact("name", "Settings Name");
    await fact("socialLinks", [{ label: "Instagram", url: "https://instagram.com/synthetic" }]);
    await header("");
    expect(await ministryIdentity(db(), people.owner, people.tenant)).toMatchObject({
      handle: "grace-house", status: "draft", visibility: "public", name: "Settings Name", logoFileId: null,
      socials: [{ network: "instagram", url: "https://instagram.com/synthetic" }], overrides: { name: false, socials: false, logo: false, cover: false } });
    // A header value equal to Settings is not an override; the short text follows the public description.
    await fact("description", "Synthetic   description.");
    await header("Settings Name");
    expect(await ministryIdentity(db(), people.owner, people.tenant)).toMatchObject({ overrides: { name: false, bio: false }, bio: "Synthetic description." });
    await header("");
    await fact("name", "Renamed In Settings");
    expect((await ministryIdentity(db(), people.owner, people.tenant))?.name).toBe("Renamed In Settings");
    await fact("name", "Settings Name");
    await header("Page Name");
    expect(await ministryIdentity(db(), people.owner, people.tenant)).toMatchObject({ name: "Page Name", overrides: { name: true }, settings: { name: "Settings Name" } });
  });

  it("publishes with only the Settings logo, and the public page shows it", async () => {
    await header("Synthetic Ministry");
    await fact("logo", "00000000-0000-4000-8000-0000000000aa");
    const page = await getBioPage(db(), people.owner, people.tenant);
    await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, definition: { ...emptyBioDefinition("Synthetic Ministry"),
      blocks: [{ type: "link", id: "logolink", hidden: false, tab: "home", label: "Site", url: "https://example.org", icon: null }] } });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: await version(people.owner, people.tenant) });
    expect(await lookupPublicBio(db(), "grace-house", { HARVEST_LINK_IN_BIO: "enabled" })).toMatchObject({ hasPhoto: true });
    await transitionBioPage(db(), people.owner, people.tenant, { action: "unpublish", version: await version(people.owner, people.tenant) });
  });

  it("inherits nothing that Settings keeps from the public, and refuses a member", async () => {
    await header("");
    await fact("name", "Hidden Name", "staff");
    await fact("socialLinks", [{ label: "Instagram", url: "https://instagram.com/hidden" }], "members");
    expect(await ministryIdentity(db(), people.owner, people.tenant)).toMatchObject({ name: "", socials: [], settings: { name: null } });
    expect((await failed(ministryIdentity(db(), people.member, people.tenant)))?.status).toBe(403);
    await header("Synthetic Ministry");
  });
});

describe("a published page follows Settings where it stores nothing", () => {
  const fact = (field: string, value: unknown, visibility = "public") => fixture.admin.query(
    `insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, $2, $3, $4)
     on conflict (tenant_id, field) do update set value = excluded.value, visibility = excluded.visibility`, [people.other, field, JSON.stringify(value), visibility]);
  const links = [{ label: "Instagram", url: "https://instagram.com/synthetic" }];
  const page = () => getPublicBio(db(), otherHandle);
  let otherHandle = "";

  it("publishes with no name of its own, shows the Settings name, and shows a rename without republishing", async () => {
    const current = await getBioPage(db(), people.outsider, people.other);
    otherHandle = current.handle;
    await fixture.admin.query("insert into ministry_profiles (tenant_id, published) values ($1, true) on conflict (tenant_id) do update set published = true", [people.other]);
    const file = randomUUID();
    await fixture.admin.query("insert into bio_files (id, tenant_id, page_id, key, kind, name, mime, size, checksum, status) values ($1, $2, $3, $4, 'photo', 'p.png', 'image/png', 10, $5, 'ready')",
      [file, people.other, current.id, `workspaces/${people.other}/bio/${current.id}/files/${file}`, "c".repeat(64)]);
    await fixture.admin.query("update bio_pages set photo_file_id = $1 where id = $2", [file, current.id]);
    const definition = { ...emptyBioDefinition(), blocks: [{ type: "share" as const, id: "share001", hidden: false, tab: "home" as const, title: "Share" }] };
    await saveBioDraft(db(), people.outsider, people.other, { version: await version(people.outsider, people.other), definition });
    // Nothing to follow yet: there is no name to show.
    await expect(transitionBioPage(db(), people.outsider, people.other, { action: "publish", version: await version(people.outsider, people.other) })).rejects.toMatchObject({ status: 400 });
    await fact("name", "Settings Name");
    await fact("description", "Synthetic   description.");
    await fact("socialLinks", links);
    await transitionBioPage(db(), people.outsider, people.other, { action: "publish", version: await version(people.outsider, people.other) });
    expect(await page()).toMatchObject({ name: "Settings Name", bio: "Synthetic description.", socials: [{ network: "instagram", url: links[0].url }] });
    await fact("name", "Renamed Later");
    expect((await page())?.name).toBe("Renamed Later");
  });

  it("drops a fact the moment it is made hidden", async () => {
    for (const [field, value] of [["name", "Renamed Later"], ["description", "Synthetic description."], ["socialLinks", links]] as const) await fact(field, value, "staff");
    const view = (await page())!;
    expect(view).toMatchObject({ name: `@${otherHandle}`, bio: "", socials: [] });
    expect(JSON.stringify(view)).not.toMatch(/Renamed Later|Synthetic description|instagram/);
  });

  it("follows the Settings logo while the page has no picture of its own, and drops it when hidden", async () => {
    await fixture.admin.query("update bio_pages set published_photo_file_id = null where tenant_id = $1", [people.other]);
    expect((await page())?.hasPhoto).toBe(false);
    await fact("logo", randomUUID());
    expect((await page())?.hasPhoto).toBe(true);
    await fact("logo", randomUUID(), "members");
    expect((await page())?.hasPhoto).toBe(false);
  });

  it("keeps a value the page set for itself", async () => {
    await fact("name", "Settings Name");
    const definition = { ...emptyBioDefinition("Own Name"), blocks: [{ type: "share" as const, id: "share001", hidden: false, tab: "home" as const, title: "Share" }] };
    await saveBioDraft(db(), people.outsider, people.other, { version: await version(people.outsider, people.other), definition });
    await transitionBioPage(db(), people.outsider, people.other, { action: "publish", version: await version(people.outsider, people.other) });
    expect((await page())?.name).toBe("Own Name");
  });
});

describe("a Website collaborator, who may not read the Settings pictures", () => {
  const fact = (field: string, value: unknown) => fixture.admin.query(
    `insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, $2, $3, 'public')
     on conflict (tenant_id, field) do update set value = excluded.value, visibility = 'public'`, [people.other, field, JSON.stringify(value)]);
  const editor = "addr-web-editor";

  it("publishes a page whose picture comes from Settings, is told there is one, and still cannot read the row", async () => {
    await fixture.db.insert(users).values({ id: editor, name: editor, email: `${editor}@example.invalid`, emailVerified: true });
    await putMember(fixture.db, people.outsider, people.other, `${editor}@example.invalid`, "viewer");
    await changeMemberAccess(fixture.db, people.outsider, people.other, { userId: editor, role: "collaborator", grants: { website: "manage" } });
    await fixture.admin.query("update bio_pages set photo_file_id = null, published_photo_file_id = null where tenant_id = $1", [people.other]);
    await fact("logo", randomUUID());
    await fact("cover", randomUUID());
    await transitionBioPage(db(), editor, people.other, { action: "publish", version: await version(editor, people.other) });
    expect(await ministryIdentity(db(), editor, people.other)).toMatchObject({ hasLogo: true, hasCover: true, logoFileId: null, coverFileId: null, settings: { hasLogo: true, hasCover: true, logoFileId: null } });
    expect(await ministryIdentity(db(), people.outsider, people.other)).toMatchObject({ hasLogo: true, hasCover: true, logoFileId: expect.any(String) });
    const seen = await withTenant(db(), editor, people.other, "bio:manage", async (tx) => (await tx.execute(sql`select 1 from ministry_profile_fields where field in ('logo','cover')`)).rows);
    expect(seen).toEqual([]);
    // Without a picture anywhere it is still refused.
    await fixture.admin.query("delete from ministry_profile_fields where tenant_id = $1 and field = 'logo'", [people.other]);
    await expect(transitionBioPage(db(), editor, people.other, { action: "publish", version: await version(editor, people.other) })).rejects.toMatchObject({ status: 400 });
    // The answer is for people who edit this page only.
    await expect(withTenant(db(), people.outsider, people.other, "bio:manage", (tx) => tx.execute(sql`select public.bio_settings_pictures(${people.tenant}::uuid)`))).rejects.toThrow();
  });
});

describe("unlisted", () => {
  it("takes the page out of the directory and refuses to list it again until it is public", async () => {
    await setChurchDirectoryOptIn(db(), people.owner, people.tenant, { optedIn: true });
    await setBioVisibility(db(), people.owner, people.tenant, { visibility: "unlisted" });
    expect(await rows("select opted_in from church_directory_entries where tenant_id=$1", [people.tenant])).toEqual([{ opted_in: false }]);
    expect(await failed(setChurchDirectoryOptIn(db(), people.owner, people.tenant, { optedIn: true }))).toEqual({ status: 409, reason: "page_unlisted" });
    // Nor does the public church search find it.
    expect((await searchChurchDirectory(db(), { name: null, cityRegion: null, after: null })).items.map((item) => item.ministryId)).not.toContain(people.tenant);
    await fixture.admin.query(`insert into ministry_profile_fields (tenant_id, field, value, visibility) values ($1, 'name', '"Synthetic Church"', 'public') on conflict (tenant_id, field) do update set visibility = 'public'`, [people.tenant]);
    // A claim needs a published profile and a public name first; then the unlisted page is what refuses it.
    await fixture.admin.query("insert into ministry_profiles (tenant_id, published) values ($1, true) on conflict (tenant_id) do update set published = true", [people.tenant]);
    expect(await failed(claimChurchListing(db(), people.owner, people.tenant, { method: "manual", publicVenues: true }))).toEqual({ status: 409, reason: "page_unlisted" });
    expect((await getBioPage(db(), people.owner, people.tenant)).visibility).toBe("unlisted");
    await setBioVisibility(db(), people.owner, people.tenant, { visibility: "public" });
    // Becoming public lists nothing by itself: the directory is its own choice.
    expect(await rows("select opted_in from church_directory_entries where tenant_id=$1", [people.tenant])).toEqual([{ opted_in: false }]);
    await setChurchDirectoryOptIn(db(), people.owner, people.tenant, { optedIn: true });
  });

  it("is the owner's or an admin's choice, and unpublished pages tell a visitor nothing", async () => {
    expect((await failed(setBioVisibility(db(), people.member, people.tenant, { visibility: "unlisted" })))?.status).toBe(403);
    await setBioVisibility(db(), people.admin, people.tenant, { visibility: "unlisted" });
    expect(await bioIsUnlisted(db(), "grace-house")).toBe(false);
  });
});

describe("a person's address", () => {
  it("needs the opt-in adult profile", async () => {
    expect(await failed(setPersonAddress(db(), people.member, { handle: "sam-sample" }))).toEqual({ status: 409, reason: "no_profile" });
    await saveMinisterProfile(db(), people.member, listed({ visibility: "hidden", adult: false }));
    expect((await failed(setPersonAddress(db(), people.member, { handle: "sam-sample" })))?.reason).toBe("no_profile");
  });

  const switchOn = () => setPersonWebPage(db(), people.member, { on: true, confirm: true });

  it("shares the namespace with ministries and can change until the web page has been on", async () => {
    await saveMinisterProfile(db(), people.member, listed({ visibility: "churches" }));
    expect((await failed(setPersonAddress(db(), people.member, { handle: "grace-house" })))?.reason).toBe("handle_taken");
    await setPersonAddress(db(), people.member, { handle: "sam-sample" });
    // Church-only is not public: there is nothing to switch on.
    expect((await failed(switchOn()))?.reason).toBe("no_profile");
    await saveMinisterProfile(db(), people.member, listed());
    await setPersonAddress(db(), people.member, { handle: "sam-example" });
  });

  it("is off until the person confirms, even with a profile that is public in the directory", async () => {
    expect(await publicPerson(db(), "sam-example")).toBeNull();
    await expect(setPersonWebPage(db(), people.member, { on: true })).rejects.toMatchObject({ name: "ZodError" });
    expect(await switchOn()).toEqual({ handle: "sam-example", locked: true, webPage: true });
    expect((await failed(setPersonAddress(db(), people.member, { handle: "sam-other" })))?.reason).toBe("handle_locked");
    expect((await checkBioHandle(db(), people.outsider, people.other, "sam-example")).problem).toBe("taken");
  });

  it("shows a visitor the directory's fields and nothing that identifies or reaches the person", async () => {
    expect(Object.keys((await publicPerson(db(), "sam-example"))!).sort()).toEqual(
      ["about", "availability", "availableUntil", "country", "displayName", "experience", "languages", "online", "region", "roles", "skills", "terms", "travel"]);
    await saveMinisterProfile(db(), people.member, listed({ paused: true }));
    expect(await publicPerson(db(), "sam-example")).toBeNull();
    // Leaving "public" switches the web page off; coming back does not switch it on again.
    for (const visibility of ["churches", "hidden"]) {
      await saveMinisterProfile(db(), people.member, listed());
      await switchOn();
      await saveMinisterProfile(db(), people.member, listed({ visibility }));
      await saveMinisterProfile(db(), people.member, listed());
      expect((await getPersonAddress(db(), people.member)).webPage).toBe(false);
      expect(await publicPerson(db(), "sam-example")).toBeNull();
    }
    await switchOn();
    await setPersonWebPage(db(), people.member, { on: false });
    expect(await publicPerson(db(), "sam-example")).toBeNull();
    await switchOn();
    await fixture.admin.query("update minister_profiles set suspended_at=now() where user_id=$1", [people.member]);
    expect(await publicPerson(db(), "sam-example")).toBeNull();
    expect((await failed(switchOn()))?.reason).toBe("no_profile");
    await removeMinisterProfile(db(), people.member);
    expect(await publicPerson(db(), "sam-example")).toBeNull();
  });

  it("does not bring a web page back with a new profile after the old one was deleted", async () => {
    await fixture.admin.query("delete from minister_profiles where user_id=$1", [people.member]);
    await saveMinisterProfile(db(), people.member, listed());
    await switchOn();
    await removeMinisterProfile(db(), people.member);
    await saveMinisterProfile(db(), people.member, listed({ about: "New synthetic text." }));
    expect((await getPersonAddress(db(), people.member)).webPage).toBe(false);
    expect(await publicPerson(db(), "sam-example")).toBeNull();
  });

  it("is in the person's data export and goes with their account", async () => {
    const { sql } = await import("drizzle-orm");
    const { withUser } = await import("../../src/server/tenancy");
    const exported = await withUser(db(), people.member, async (tx) => JSON.stringify((await tx.execute(sql`select * from public.account_export()`)).rows));
    expect(exported).toContain("sam-example");
    await withUser(db(), people.member, (tx) => tx.execute(sql`select public.account_delete(${"DELETE"})`));
    expect(await rows("select 1 from public_addresses where user_id=$1", [people.member])).toEqual([]);
  });

  it("holds a deleted person's address for 90 days as a hash, then frees it", async () => {
    const held = await rows("select hash, until > now() + interval '89 days' as long, until <= now() + interval '90 days' as short from public_address_holds");
    expect(held).toEqual([{ hash: expect.stringMatching(/^[0-9a-f]{64}$/), long: true, short: true }]);
    for (const handle of ["sam-example", "samexample", "sam-examp1e"])
      expect((await checkBioHandle(db(), people.outsider, people.other, handle)).problem).toBe("taken");
    await fixture.admin.query("update public_address_holds set until=now() - interval '1 second'");
    expect((await checkBioHandle(db(), people.outsider, people.other, "sam-example")).available).toBe(true);
    const { rows: [{ outcome }] } = await fixture.workerPool.query("select public.retention_run_rule($1) as outcome", ["public_address_holds"]);
    expect(outcome).toMatchObject({ rule: "public_address_holds", deleted: 1, errorCode: null });
    expect(await rows("select 1 from public_address_holds")).toEqual([]);
  });
});
