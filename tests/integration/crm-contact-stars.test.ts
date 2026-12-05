import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { crmContactStars, users } from "../../src/db/schema";
import { createContact, eraseContact, listContacts } from "../../src/server/contacts";
import { createFieldDefinition, patchRecordFields } from "../../src/server/crm-fields";
import { mergeContacts } from "../../src/server/crm-merge";
import { setContactStar } from "../../src/server/crm-stars";
import { withTenant } from "../../src/server/tenancy";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { DEMO_MINISTRY, demoPeople, seedDemoMinistry } from "../../scripts/demo-ministry-data";

// 0194 starred people and the demo ministry seed against a real database with row security. Synthetic data and @example.invalid only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const owner = "star-owner", colleague = "star-colleague", stranger = "star-stranger", demoOwner = "star-demo-owner";
const people: { id: string; version: number }[] = [];

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values([owner, colleague, stranger, demoOwner].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Stars ministry")).tenantId;
  otherTenant = (await createWorkspace(f.db, stranger, "Other stars ministry")).tenantId;
  await putMember(f.db, owner, tenant, `${colleague}@example.invalid`, "member");
  for (const name of ["Ana Synthetic", "Bogdan Synthetic", "Carla Synthetic", "Dan Synthetic"]) {
    people.push(await createContact(f.db, owner, tenant, { name, email: `${name.split(" ")[0].toLowerCase()}@example.invalid` } as never) as { id: string; version: number });
  }
}, 240_000);
afterAll(async () => { await f?.close(); });

const starRows = (user: string, workspace: string) => withTenant(f.db, user, workspace, "contacts:read", (tx) => tx.select().from(crmContactStars));

describe("starred people (0194)", () => {
  it("stars and unstars for the caller only, idempotently", async () => {
    expect(await setContactStar(f.db, owner, tenant, people[0].id, { starred: true })).toEqual({ starred: true });
    expect(await setContactStar(f.db, owner, tenant, people[0].id, { starred: true })).toEqual({ starred: true });
    await setContactStar(f.db, owner, tenant, people[1].id, { starred: true });
    await setContactStar(f.db, colleague, tenant, people[2].id, { starred: true });
    expect((await starRows(owner, tenant)).map((row) => row.contactId).sort()).toEqual([people[0].id, people[1].id].sort());
    // The colleague never sees the owner's stars, and the owner never sees the colleague's.
    expect((await starRows(colleague, tenant)).map((row) => row.contactId)).toEqual([people[2].id]);
    await setContactStar(f.db, owner, tenant, people[1].id, { starred: false });
    expect((await starRows(owner, tenant)).map((row) => row.contactId)).toEqual([people[0].id]);
    await expect(setContactStar(f.db, owner, tenant, people[0].id, { starred: "yes" })).rejects.toThrow();
  });

  it("refuses another ministry's person and anyone outside the ministry", async () => {
    await expect(setContactStar(f.db, stranger, otherTenant, people[0].id, { starred: true })).rejects.toMatchObject({ status: 404 });
    await expect(setContactStar(f.db, stranger, tenant, people[0].id, { starred: true })).rejects.toBeTruthy();
    expect(await starRows(stranger, otherTenant)).toEqual([]);
  });

  it("row security blocks writing a star for someone else or in another ministry", async () => {
    await expect(withTenant(f.db, owner, tenant, "contacts:read", async (tx) => {
      await tx.execute(sql`select set_config('app.crm_contact_stars_erase', ${tenant}, true)`);
      expect((await tx.select().from(crmContactStars)).map((row) => row.userId)).toEqual([owner]);
      return tx.insert(crmContactStars).values({ tenantId: tenant, userId: colleague, contactId: people[3].id });
    })).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(withTenant(f.db, stranger, otherTenant, "contacts:read", (tx) => tx.insert(crmContactStars).values({ tenantId: tenant, userId: stranger, contactId: people[3].id }))).rejects.toBeTruthy();
    // harvest_app may not update rows at all.
    await expect(withTenant(f.db, owner, tenant, "contacts:read", (tx) => tx.update(crmContactStars).set({ createdAt: new Date(0) }))).rejects.toBeTruthy();
  });

  it("lists each member's own stars and filters on them", async () => {
    const mine = await listContacts(f.db, owner, tenant, {});
    expect(mine.rows.filter((row) => row.starred).map((row) => row.id)).toEqual([people[0].id]);
    const theirs = await listContacts(f.db, colleague, tenant, {});
    expect(theirs.rows.filter((row) => row.starred).map((row) => row.id)).toEqual([people[2].id]);
    expect((await listContacts(f.db, owner, tenant, { f: ["starred~is~true"] })).rows.map((row) => row.id)).toEqual([people[0].id]);
    expect((await listContacts(f.db, colleague, tenant, { f: ["starred~is~true"] })).rows.map((row) => row.id)).toEqual([people[2].id]);
    expect((await listContacts(f.db, owner, tenant, { f: ["starred~is~false"] })).total).toBe(people.length - 1);
  });

  it("returns the ministry's two most used tags", async () => {
    expect((await listContacts(f.db, owner, tenant, {})).tags).toEqual([]);
    const field = await createFieldDefinition(f.db, owner, tenant, { objectType: "person", label: "Relationship", key: "relationship", type: "multi_select",
      options: [{ value: "partner", label: "Partner" }, { value: "volunteer", label: "Volunteer" }, { value: "leader", label: "Leader" }] });
    const tagsFor = [["volunteer"], ["volunteer", "partner"], ["leader"], ["volunteer"]];
    for (const [index, person] of people.entries()) await patchRecordFields(f.db, owner, tenant, "person", person.id, { values: { [field.key]: tagsFor[index] }, version: person.version });
    const list = await listContacts(f.db, owner, tenant, {});
    expect(list.tags.map((tag) => [tag.label, tag.count])).toEqual([["Volunteer", 3], ["Partner", 1]]);
    expect((await listContacts(f.db, owner, tenant, { f: [`${list.tags[0].field}~any_of~volunteer`] })).total).toBe(3);
  });

  it("erasing a person removes it from everyone's stars", async () => {
    await setContactStar(f.db, owner, tenant, people[2].id, { starred: true });
    await eraseContact(f.db, owner, tenant, people[2].id);
    const { rows } = await f.admin.query("select user_id from public.crm_contact_stars where tenant_id = $1 and contact_id = $2", [tenant, people[2].id]);
    expect(rows).toEqual([]);
    expect((await starRows(colleague, tenant))).toEqual([]);
    expect((await starRows(owner, tenant)).map((row) => row.contactId)).toEqual([people[0].id]);
  });

  it("merges source and target stars per user, preserving both private ownership and the existing target star", async () => {
    const target = await createContact(f.db, owner, tenant, { name: "Merge target" });
    const source = await createContact(f.db, owner, tenant, { name: "Merge source" });
    const unrelated = await createContact(f.db, stranger, otherTenant, { name: "Unrelated person" });
    await putMember(f.db, owner, tenant, `${stranger}@example.invalid`, "member");
    await setContactStar(f.db, owner, tenant, target.id, { starred: true });
    await setContactStar(f.db, owner, tenant, source.id, { starred: true });
    await setContactStar(f.db, colleague, tenant, source.id, { starred: true });
    await setContactStar(f.db, stranger, tenant, target.id, { starred: true });
    await setContactStar(f.db, stranger, otherTenant, unrelated.id, { starred: true });

    const before = await Promise.all([starRows(owner, tenant), starRows(colleague, tenant), starRows(stranger, tenant), starRows(stranger, otherTenant)]);
    const targetStar = before[0].find((row) => row.contactId === target.id);
    const movedStar = before[1].find((row) => row.contactId === source.id);
    expect(targetStar).toBeDefined();
    expect(movedStar).toBeDefined();

    const mergeInput = { sourceId: source.id, targetVersion: target.version, sourceVersion: source.version };
    await expect(mergeContacts(f.db, colleague, tenant, target.id, mergeInput)).rejects.toMatchObject({ status: 403 });
    await expect(mergeContacts(f.db, stranger, otherTenant, unrelated.id, mergeInput)).rejects.toMatchObject({ status: 404 });
    await expect(withTenant(f.db, colleague, tenant, "contacts:read", (tx) => tx.execute(
      sql`select public.merge_contacts(${tenant}::uuid, ${target.id}::uuid, ${source.id}::uuid)`,
    ))).rejects.toMatchObject({ cause: { code: "42501" } });

    expect(await mergeContacts(f.db, owner, tenant, target.id, mergeInput)).toMatchObject({ id: target.id });
    const pair = (rows: Awaited<ReturnType<typeof starRows>>) => rows.filter((row) => [target.id, source.id].includes(row.contactId));
    expect(pair(await starRows(owner, tenant))).toEqual([targetStar]);
    expect(pair(await starRows(colleague, tenant))).toEqual([{ ...movedStar, contactId: target.id }]);
    expect(pair(await starRows(stranger, tenant))).toEqual(pair(before[2]));
    expect(await starRows(stranger, otherTenant)).toEqual(before[3]);
    const { rows } = await f.admin.query(`select user_id, contact_id from public.crm_contact_stars
      where tenant_id = $1 and contact_id in ($2, $3) order by user_id`, [tenant, target.id, source.id]);
    expect(rows).toEqual([colleague, owner, stranger].map((user_id) => ({ user_id, contact_id: target.id })));
  });

  it("leaving the ministry removes the member's stars", async () => {
    await setContactStar(f.db, colleague, tenant, people[3].id, { starred: true });
    await f.admin.query("delete from public.workspace_members where tenant_id = $1 and user_id = $2", [tenant, colleague]);
    const { rows } = await f.admin.query("select 1 from public.crm_contact_stars where tenant_id = $1 and user_id = $2", [tenant, colleague]);
    expect(rows).toEqual([]);
  });
});

describe("demo ministry seed", () => {
  it("creates the demo ministry once, through the app's services", async () => {
    const summary = await seedDemoMinistry(f.db, demoOwner, { admin: f.admin, slugSuffix: "it" });
    expect(summary).toMatchObject({ people: demoPeople.length, organizations: 5, starred: demoPeople.filter((person) => person.starred).length, communities: 3, posts: 6,
      tasks: 6, projects: 2, events: 3, backdated: true });
    expect(summary.gifts).toBeGreaterThanOrEqual(25);
    expect(summary.notifications).toBeGreaterThan(0);
    const list = await listContacts(f.db, demoOwner, summary.tenantId, {});
    expect(list.total).toBe(demoPeople.length);
    expect(list.tags.map((tag) => tag.label)).toEqual(["Partner", "Volunteer"]);
    expect((await listContacts(f.db, demoOwner, summary.tenantId, { f: ["starred~is~true"] })).total).toBe(summary.starred);
    expect(list.rows.every((row) => row.identifiers.every((item) => !item.value || item.value.endsWith("@example.invalid")))).toBe(true);
    const { rows } = await f.admin.query("select name from public.workspaces where tenant_id = $1", [summary.tenantId]);
    expect(rows[0].name).toBe(DEMO_MINISTRY);
    await expect(seedDemoMinistry(f.db, demoOwner, { slugSuffix: "it2" })).rejects.toThrow("DEMO_SEED_ALREADY_SEEDED");
  }, 240_000);

  it("never writes history in the future when seeded just after midnight UTC", async () => {
    const earlyOwner = "star-demo-early";
    await f.db.insert(users).values({ id: earlyOwner, name: earlyOwner, email: `${earlyOwner}@example.invalid` });
    // Today 00:30 UTC, or the real time if that is still ahead. Consent times are checked against the real clock and events must
    // end after it, so `now` has to stay on today's UTC day and never be more than five minutes ahead; 09:00 and 10:00 are after it.
    const wall = Date.now();
    const early = new Date(Math.min(wall, new Date(wall).setUTCHours(0, 30, 0, 0)));
    const summary = await seedDemoMinistry(f.db, earlyOwner, { admin: f.admin, slugSuffix: "early", now: early });
    expect(summary).toMatchObject({ people: demoPeople.length, backdated: true });
    const { rows } = await f.admin.query("select max(created_at) as latest from public.contacts where tenant_id = $1", [summary.tenantId]);
    expect(new Date(rows[0].latest).getTime()).toBeLessThanOrEqual(early.getTime());
    const consents = await f.admin.query("select max(occurred_at) as latest from public.contact_consents where tenant_id = $1", [summary.tenantId]);
    expect(new Date(consents.rows[0].latest).getTime()).toBeLessThanOrEqual(early.getTime());
  }, 240_000);
});
