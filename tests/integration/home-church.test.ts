import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { users } from "../../src/db/schema";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { churchPage, homeChurch, removeHomeChurch, setHomeChurch } from "../../src/server/home-church";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { withUser } from "../../src/server/tenancy";
import { createCommunity } from "../../src/server/communities";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

const staff = "hc-staff", person = "hc-person", other = "hc-other", member = "hc-member";
let f: Awaited<ReturnType<typeof testDatabase>>;
let listed: string, unlisted: string, nonprofit: string;

async function ministry(key: string, audience: "church" | "ministry_nonprofit", options: { verified?: boolean; published?: boolean } = {}) {
  const owner = `hc-${key}`;
  await f.db.insert(users).values({ id: owner, name: owner, email: `${owner}@example.invalid` });
  const tenant = (await createWorkspace(f.db, owner, `Workspace ${key}`, audience)).tenantId;
  await saveMinistryProfile(f.db, owner, tenant, {
    version: 0, published: options.published ?? true,
    fields: { name: { value: `Church ${key}`, visibility: "public" }, phone: { value: "000 private", visibility: "staff" }, website: { value: "https://church.example.invalid", visibility: "public" } },
    locations: [
      { name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public", serviceTimes: ["Sunday 10:00"] },
      { name: "Private room", address1: "2 Hidden Road", city: "Exampleton", country: "Testland", primary: false, visibility: "staff" },
    ],
  });
  if (options.verified) {
    await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
    await staffVerifyChurch(f.db, staff, tenant, { verified: true });
  }
  return { owner, tenant };
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, person, other, member].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  listed = (await ministry("listed", "church", { verified: true })).tenant;
  const quiet = await ministry("unlisted", "church");
  unlisted = quiet.tenant;
  await putMember(f.db, quiet.owner, unlisted, `${member}@example.invalid`, "member");
  nonprofit = (await ministry("nonprofit", "ministry_nonprofit")).tenant;
}, 240_000);
afterAll(async () => { await f?.close(); });

it("starts with none, takes a listed church and replaces it, one per person", async () => {
  expect(await homeChurch(f.db, person)).toBeNull();
  expect((await setHomeChurch(f.db, person, { tenantId: listed })).homeChurch).toEqual({ id: listed, name: "Church listed", logo: null });
  expect((await setHomeChurch(f.db, member, { tenantId: unlisted })).homeChurch).toMatchObject({ name: "Church unlisted" });
  expect((await setHomeChurch(f.db, member, { tenantId: listed })).homeChurch).toMatchObject({ id: listed });
  expect((await f.admin.query("select count(*)::int as n from home_churches where user_id = $1", [member])).rows[0].n).toBe(1);
});

it("refuses a church that is neither listed nor the person's own, like one that does not exist", async () => {
  for (const tenantId of [unlisted, nonprofit, "00000000-0000-4000-8000-000000000000"]) {
    await expect(setHomeChurch(f.db, person, { tenantId })).rejects.toMatchObject({ status: 404 });
    await expect(churchPage(f.db, other, tenantId)).rejects.toMatchObject({ status: 404 });
  }
  expect((await homeChurch(f.db, person))?.id).toBe(listed);
});

it("lets an active member of a church's community choose it, listed or not, but not a pending one", async () => {
  const community = await createCommunity(f.db, "hc-unlisted", unlisted, { name: "Synthetic group", slug: "synthetic-home-group" }) as { id: string };
  const join = (status: string) => f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, status) values ($1, $2, $3, $4) on conflict (tenant_id, community_id, user_id) do update set status = excluded.status", [unlisted, community.id, other, status]);
  await join("pending");
  await expect(setHomeChurch(f.db, other, { tenantId: unlisted })).rejects.toMatchObject({ status: 404 });
  await join("active");
  expect((await setHomeChurch(f.db, other, { tenantId: unlisted })).homeChurch).toMatchObject({ name: "Church unlisted" });
  await removeHomeChurch(f.db, other);
});

it("shows public facts only, and Serving only when it applies", async () => {
  const page = await churchPage(f.db, person, listed);
  expect(page.church).toMatchObject({ name: "Church listed", listed: true, home: true, belongs: false, fields: { website: "https://church.example.invalid" } });
  expect(page.church.locations).toEqual([{ name: "Hall", address1: "1 Example Road", address2: null, city: "Exampleton", region: null, postalCode: null, country: "Testland", serviceTimes: ["Sunday 10:00"], services: [], latitude: null, longitude: null }]);
  expect(JSON.stringify(page)).not.toMatch(/000 private|Hidden Road|hc-listed/);
  expect(page.serving).toEqual({ shifts: [], canAssign: false });
  expect((await churchPage(f.db, "hc-listed", listed)).serving).toEqual({ shifts: [], canAssign: true });
});

it("is private: only the person reads or removes their row, and nothing else is created", async () => {
  const theirs = await withUser(f.db, "hc-listed", (tx) => tx.execute(sql`select * from home_churches`));
  expect(theirs.rows).toEqual([]);
  await expect(withUser(f.db, other, (tx) => tx.execute(sql`insert into home_churches (user_id, tenant_id) values (${other}, ${listed}::uuid)`))).rejects.toMatchObject({ cause: { code: "42501" } });
  await withUser(f.db, other, (tx) => tx.execute(sql`delete from home_churches`));
  expect((await homeChurch(f.db, person))?.id).toBe(listed);
  const rows = await f.admin.query("select (select count(*) from contacts where tenant_id = $1)::int as contacts, (select count(*) from workspace_members where tenant_id = $1 and user_id = $2)::int as members", [listed, person]);
  expect(rows.rows[0]).toEqual({ contacts: 0, members: 0 });
});

it("keeps the name and page for the person when the church is unlisted, and nobody else finds it", async () => {
  await setChurchDirectoryOptIn(f.db, "hc-listed", listed, { optedIn: false });
  expect((await churchPage(f.db, person, listed)).church).toMatchObject({ name: "Church listed", listed: false, home: true });
  await expect(churchPage(f.db, other, listed)).rejects.toMatchObject({ status: 404 });
  await f.admin.query("update ministry_profiles set published = false where tenant_id = $1", [listed]);
  expect((await churchPage(f.db, person, listed)).church).toMatchObject({ name: "Church listed", fields: {}, locations: [] });
  await f.admin.query("update ministry_profiles set published = true where tenant_id = $1", [listed]);
});

it("is in the data export, goes with the account and can be removed", async () => {
  const exported = await withUser(f.db, person, (tx) => tx.execute<{ data: unknown }>(sql`select public.account_export() as data`));
  expect(JSON.stringify(exported.rows)).toContain("homeChurch");
  expect(JSON.stringify(exported.rows)).toContain(listed);
  expect(await removeHomeChurch(f.db, person)).toEqual({ homeChurch: null });
  expect(await homeChurch(f.db, person)).toBeNull();
  await withUser(f.db, member, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select count(*)::int as n from home_churches")).rows[0].n).toBe(0);
});

it("never writes a home church back for a deleted account, even for a choice that was waiting on the deletion", async () => {
  const user = "hc-racing";
  await f.db.insert(users).values({ id: user, name: user, email: `${user}@example.invalid` });
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  const deleting = await pool.connect();
  try {
    await deleting.query("begin");
    await deleting.query("select set_config('app.user_id', $1, true)", [user]);
    expect((await deleting.query("select public.account_delete('DELETE') as v")).rows[0].v.outcome).toBe("deleted");
    const late = setHomeChurch(f.db, user, { tenantId: listed }).then(() => "saved", (error: { status?: number }) => error.status);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await deleting.query("commit");
    expect(await late).toBe(404);
  } finally {
    deleting.release();
    await pool.end();
  }
  expect((await f.admin.query("select count(*)::int as n from home_churches where user_id = $1", [user])).rows[0].n).toBe(0);
});

it("leaves the caller's ministry scope and no flag of its own behind", async () => {
  const names = ["app.tenant_id", "app.home_church", "app.church_directory_read"];
  for (const before of ["", nonprofit]) {
    for (const tenant of [listed, unlisted, "00000000-0000-4000-8000-000000000000"]) {
      const after = await withUser(f.db, person, async (tx) => {
        await tx.execute(sql`select set_config('app.tenant_id', ${before}, true)`);
        await tx.execute(sql`select public.church_page(${tenant}::uuid)`);
        await tx.execute(sql`select public.home_church_set(${tenant}::uuid)`);
        return Promise.all(names.map(async (name) => (await tx.execute<{ v: string }>(sql`select coalesce(current_setting(${name}, true), '') as v`)).rows[0].v));
      });
      expect(after, `${tenant} with ${before || "no scope"}`).toEqual([before, "", ""]);
    }
  }
  await removeHomeChurch(f.db, person);
});

it("is closed in production", async () => {
  vi.stubEnv("HARVEST_ENV", "production");
  expect(await homeChurch(f.db, person)).toBeNull();
  await expect(setHomeChurch(f.db, person, { tenantId: listed })).rejects.toMatchObject({ status: 404 });
  await expect(churchPage(f.db, person, listed)).rejects.toMatchObject({ status: 404 });
  vi.unstubAllEnvs();
});
