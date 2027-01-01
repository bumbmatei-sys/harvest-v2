import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createContact, listContacts } from "../../src/server/contacts";
import { createTask, updateTask } from "../../src/server/crm-tasks";
import { repeatEvent, saveEvent, transitionEvent, transitionEventSeries } from "../../src/server/events";
import { archiveCommunity, createCommunity, grantCommunityAccess } from "../../src/server/communities";
import { changeMinistryPlan, checkCapacity, getMinistryUsage, ministryPlan, requireFeature } from "../../src/server/plans";
import { withTenant } from "../../src/server/tenancy";
import { setConnectionEnabled } from "../../src/server/social/service";
import { depsFor, newFake } from "./social-layer-fixture";
import { planLimit, meterIds, type MeterId } from "../../src/lib/plan-catalog";

vi.mock("server-only", () => ({}));

// The enforcement switch is read at call time, so the suite turns it on for its own calls and restores it afterwards.
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenantA: string, tenantB: string;
const previousSwitch = process.env.HARVEST_PLAN_ENFORCEMENT;

beforeAll(async () => {
  process.env.HARVEST_PLAN_ENFORCEMENT = "enforced";
  fixture = await testDatabase();
  await fixture.db.insert(users).values(["owner-a", "admin-a", "member-a", "owner-b", "outsider", "extra", "owner-c", "owner-d", "owner-limits", "owner-e"].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenantA = (await createWorkspace(fixture.db, "owner-a", "Plan A")).tenantId;
  tenantB = (await createWorkspace(fixture.db, "owner-b", "Plan B")).tenantId;
  // Free has one seat (the owner), so the admin is added as a member here and promoted once the ministry is on Starter.
  await putMember(fixture.db, "owner-a", tenantA, "admin-a@example.invalid", "member");
  await putMember(fixture.db, "owner-a", tenantA, "member-a@example.invalid", "member");
});
afterAll(async () => {
  if (previousSwitch === undefined) delete process.env.HARVEST_PLAN_ENFORCEMENT; else process.env.HARVEST_PLAN_ENFORCEMENT = previousSwitch;
  await fixture?.close();
});

// Runs one capacity check in an authorized tenant transaction, as the create paths do.
const capacity = (user: string, tenant: string, meter: MeterId, delta: number) =>
  withTenant(fixture.db, user, tenant, "workspace:read", (tx, id) => checkCapacity(tx, id, meter, delta));

describe("ministry plan storage and row-level security", () => {
  it("forces RLS on both plan tables and lets the app role neither delete a plan nor rewrite its history", async () => {
    const flags = await fixture.admin.query("select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('ministry_plans', 'ministry_plan_changes') order by relname");
    expect(flags.rows).toEqual([
      { relname: "ministry_plan_changes", relrowsecurity: true, relforcerowsecurity: true },
      { relname: "ministry_plans", relrowsecurity: true, relforcerowsecurity: true },
    ]);
    const grants = await fixture.admin.query(`select has_table_privilege('harvest_app', 'ministry_plans', 'DELETE') as plan_delete,
      has_table_privilege('harvest_app', 'ministry_plan_changes', 'UPDATE') as history_update, has_table_privilege('harvest_app', 'ministry_plan_changes', 'DELETE') as history_delete`);
    expect(grants.rows).toEqual([{ plan_delete: false, history_update: false, history_delete: false }]);
  });

  it("treats a ministry with no plan row as Free", async () => {
    expect(await withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => ministryPlan(tx, id))).toEqual({ plan: "free", override: null });
  });

  it("does not let another ministry's owner write this ministry's plan", async () => {
    const changed = await withTenant(fixture.db, "owner-b", tenantB, "plan:manage", (tx) =>
      tx.execute(sql`update ministry_plans set plan = 'organization' where tenant_id = ${tenantA}::uuid`));
    expect(changed.rowCount).toBe(0);
    expect(await withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => ministryPlan(tx, id))).toEqual({ plan: "free", override: null });
  });
});

describe("Free caps, per meter", () => {
  it("refuses one record beyond each finite Free limit and accepts exactly the limit", async () => {
    for (const meter of meterIds) {
      const limit = planLimit("free", meter);
      if (limit === "unlimited") continue;
      if (limit === 0) {
        // Paid-only on Free: a feature refusal, not a count.
        await expect(capacity("owner-a", tenantA, meter, 1), meter).rejects.toMatchObject({ status: 403, details: { reason: "plan_feature", meter } });
        continue;
      }
      // The room left is the limit minus what is already used (the owner already holds the one Free seat).
      const used = (await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters[meter].used;
      const room = limit - used;
      await expect(capacity("owner-a", tenantA, meter, room), meter).resolves.toMatchObject({ meter, limit, state: "full" });
      await expect(capacity("owner-a", tenantA, meter, room + 1), meter).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit", meter, limit } });
    }
  });

  it("refuses the 101st contact, keeps the first 100 readable, and reports the meter as full", async () => {
    for (let index = 0; index < 100; index += 1) await createContact(fixture.db, "owner-a", tenantA, { name: `Synthetic person ${index}` });
    await expect(createContact(fixture.db, "owner-a", tenantA, { name: "Synthetic person 100" })).rejects.toMatchObject({
      status: 403, details: { reason: "plan_limit", meter: "contacts", limit: 100 },
    });
    const usage = await getMinistryUsage(fixture.db, "owner-a", tenantA);
    expect(usage.meters.contacts).toMatchObject({ used: 100, limit: 100, state: "full" });
    // Reading over the cap is never blocked: the list still returns the records that exist.
    expect(await listContacts(fixture.db, "owner-a", tenantA)).toBeDefined();
  });

  it("refuses a second community on Free, and leaves the first one in place", async () => {
    await createCommunity(fixture.db, "owner-a", tenantA, { slug: "synthetic-community-one", name: "Synthetic community one" });
    await expect(createCommunity(fixture.db, "owner-a", tenantA, { slug: "synthetic-community-two", name: "Synthetic community two" })).rejects.toMatchObject({
      status: 403, details: { reason: "plan_limit", meter: "communities", limit: 1 },
    });
  });
});

describe("paid plans allow more", () => {
  it("lets an owner move to Starter, and refuses anyone else", async () => {
    await expect(changeMinistryPlan(fixture.db, "admin-a", tenantA, { plan: "starter" })).rejects.toMatchObject({ status: 403 });
    await expect(changeMinistryPlan(fixture.db, "member-a", tenantA, { plan: "starter" })).rejects.toMatchObject({ status: 403 });
    await expect(changeMinistryPlan(fixture.db, "owner-a", tenantA, { plan: "starter" })).resolves.toEqual({ plan: "starter", changed: true });
    const history = await fixture.admin.query("select from_plan, to_plan, actor_id from ministry_plan_changes where tenant_id = $1", [tenantA]);
    expect(history.rows).toEqual([{ from_plan: "free", to_plan: "starter", actor_id: "owner-a" }]);
    const audit = await fixture.admin.query("select count(*)::int as n from audit_logs where tenant_id = $1 and action = 'ministry.plan_change'", [tenantA]);
    expect(audit.rows[0].n).toBe(1);
  });

  it("allows the higher Starter limits and the Starter features", async () => {
    await expect(createCommunity(fixture.db, "owner-a", tenantA, { slug: "synthetic-community-two", name: "Synthetic community two" })).resolves.toBeDefined();
    await expect(capacity("owner-a", tenantA, "communities", 1)).resolves.toMatchObject({ limit: 3, state: "full" });
    await expect(capacity("owner-a", tenantA, "socialAccounts", 1)).resolves.toMatchObject({ limit: 2, state: "ok" });
    await expect(withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => requireFeature(tx, id, "websiteBuilder"))).resolves.toBeUndefined();
    await expect(withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => requireFeature(tx, id, "customRoles"))).rejects.toMatchObject({ status: 403, details: { reason: "plan_feature" } });
  });

  it("allows a second owner or admin on Starter and refuses a third", async () => {
    // Seats are owner-a and admin-a (promoted here); the third is refused and never becomes a member.
    await putMember(fixture.db, "owner-a", tenantA, "admin-a@example.invalid", "admin");
    await expect(putMember(fixture.db, "owner-a", tenantA, "outsider@example.invalid", "admin")).rejects.toMatchObject({
      status: 403, details: { reason: "plan_limit", meter: "seats", limit: 2 },
    });
    expect((await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters.seats).toMatchObject({ used: 2, limit: 2, state: "full" });
  });

  it("counts a person in two communities once toward community members", async () => {
    // Starter allows 3 communities; two were created above, so use the first two here.
    const third = await createCommunity(fixture.db, "owner-a", tenantA, { slug: "synthetic-community-three", name: "Synthetic community three" });
    const existing = await fixture.admin.query("select id from communities where tenant_id = $1 and slug = 'synthetic-community-two'", [tenantA]);
    const secondId = existing.rows[0].id as string;
    const before = (await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters.communityMembers.used;
    await grantCommunityAccess(fixture.db, "owner-a", tenantA, third.id, { userId: "member-a" });
    await grantCommunityAccess(fixture.db, "owner-a", tenantA, secondId, { userId: "member-a" });
    expect((await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters.communityMembers.used).toBe(before + 1);
  });

  it("allows Max multi-campus and Pro custom roles only on those plans", async () => {
    await changeMinistryPlan(fixture.db, "owner-a", tenantA, { plan: "pro" });
    await expect(withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => requireFeature(tx, id, "customRoles"))).resolves.toBeUndefined();
    await expect(withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => requireFeature(tx, id, "multiCampus"))).rejects.toMatchObject({ status: 403 });
    await changeMinistryPlan(fixture.db, "owner-a", tenantA, { plan: "organization" });
    await expect(withTenant(fixture.db, "owner-a", tenantA, "plan:read", (tx, id) => requireFeature(tx, id, "multiCampus"))).resolves.toBeUndefined();
  });
});

describe("tenant isolation and counting", () => {
  it("does not count another ministry's records", async () => {
    const before = (await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters.contacts.used;
    await createContact(fixture.db, "owner-b", tenantB, { name: "Synthetic other ministry" });
    await createContact(fixture.db, "owner-b", tenantB, { name: "Synthetic other ministry two" });
    expect((await getMinistryUsage(fixture.db, "owner-a", tenantA)).meters.contacts.used).toBe(before);
    expect((await getMinistryUsage(fixture.db, "owner-b", tenantB)).meters.contacts.used).toBe(2);
  });

  it("honours a staff override: every meter and feature unlimited for that ministry only", async () => {
    await fixture.admin.query("insert into ministry_plans (tenant_id, plan, staff_override) values ($1, 'free', 'all_features') on conflict (tenant_id) do update set staff_override = 'all_features'", [tenantB]);
    await expect(capacity("owner-b", tenantB, "socialAccounts", 1_000)).resolves.toMatchObject({ limit: "unlimited", state: "ok" });
    await expect(capacity("owner-b", tenantB, "contacts", 1_000_000)).resolves.toMatchObject({ limit: "unlimited" });
    await expect(withTenant(fixture.db, "owner-b", tenantB, "plan:read", (tx, id) => requireFeature(tx, id, "multiCampus"))).resolves.toBeUndefined();
    // Tenant A is still on its own plan (Organization by this point in the suite, so eight social accounts).
    await expect(capacity("owner-a", tenantA, "socialAccounts", 1)).resolves.toMatchObject({ limit: 8 });
  });

  it("does nothing when the enforcement switch is off, so production stays unchanged until it is turned on", async () => {
    const result = await withTenant(fixture.db, "owner-a", tenantA, "workspace:read", (tx, id) => checkCapacity(tx, id, "contacts", 1_000_000, {}));
    expect(result).toBeNull();
  });

  it("covers every meter in the usage read", async () => {
    const usage = await getMinistryUsage(fixture.db, "owner-a", tenantA);
    expect(Object.keys(usage.meters).sort()).toEqual([...meterIds].sort());
    expect(usage.plan).toBe("organization");
    expect(usage.enforced).toBe(true);
  });

  it("shows the plan and usage to owners only: an admin and a member are refused the read (Settings > Plan and usage)", async () => {
    await expect(getMinistryUsage(fixture.db, "owner-a", tenantA)).resolves.toMatchObject({ plan: "organization" });
    await expect(getMinistryUsage(fixture.db, "admin-a", tenantA)).rejects.toMatchObject({ status: 403 });
    await expect(getMinistryUsage(fixture.db, "member-a", tenantA)).rejects.toMatchObject({ status: 403 });
  });
});

describe("publishing an event is the active-events capacity event", () => {
  it("publishes one event on Free, refuses a second, and frees the slot when the first is cancelled", async () => {
    const tenantC = (await createWorkspace(fixture.db, "owner-c", "Plan C")).tenantId;
    const first = randomUUID(), second = randomUUID();
    const window = { timeZone: "UTC", startsAt: "2027-01-10T10:00:00Z", endsAt: "2027-01-10T11:00:00Z", title: "Synthetic gathering" };
    const savedFirst = await saveEvent(fixture.db, "owner-c", tenantC, first, { ...window, version: 0 });
    const savedSecond = await saveEvent(fixture.db, "owner-c", tenantC, second, { ...window, version: 0 });
    if (savedFirst.outcome !== "ok" || savedSecond.outcome !== "ok") throw new Error("the synthetic events were not saved");
    const published = await transitionEvent(fixture.db, "owner-c", tenantC, first, { action: "publish", version: savedFirst.event.version });
    expect(published).toMatchObject({ status: "published" });
    await expect(transitionEvent(fixture.db, "owner-c", tenantC, second, { action: "publish", version: savedSecond.event.version })).rejects.toMatchObject({
      status: 403, details: { reason: "plan_limit", meter: "activeEvents", limit: 1 },
    });
    await transitionEvent(fixture.db, "owner-c", tenantC, first, { action: "cancel", version: published.version });
    await expect(transitionEvent(fixture.db, "owner-c", tenantC, second, { action: "publish", version: savedSecond.event.version })).resolves.toMatchObject({ status: "published" });
  });
});

describe("what the counts leave out", () => {
  it("counts a repeating event once and an archived community not at all", async () => {
    const tenantE = (await createWorkspace(fixture.db, "owner-e", "Plan E")).tenantId, id = randomUUID();
    const saved = await saveEvent(fixture.db, "owner-e", tenantE, id, { timeZone: "UTC", startsAt: "2027-01-10T10:00:00Z", endsAt: "2027-01-10T11:00:00Z", title: "Synthetic weekly", version: 0 });
    if (saved.outcome !== "ok") throw new Error("the synthetic event was not saved");
    await repeatEvent(fixture.db, "owner-e", tenantE, id, { version: saved.event.version, frequency: "weekly", until: "2027-01-31" });
    const draft = (await fixture.admin.query("select version from events where id = $1", [id])).rows[0];
    await transitionEventSeries(fixture.db, "owner-e", tenantE, id, { action: "publish", version: draft.version });
    expect((await fixture.admin.query("select count(*)::int as n from events where tenant_id = $1 and status = 'published'", [tenantE])).rows[0].n).toBe(4);
    const used = async (meter: "activeEvents" | "communities") => (await getMinistryUsage(fixture.db, "owner-e", tenantE)).meters[meter].used;
    expect(await used("activeEvents")).toBe(1);

    const community = await createCommunity(fixture.db, "owner-e", tenantE, { name: "Synthetic circle", slug: `plan-${randomUUID().slice(0, 8)}` });
    expect(await used("communities")).toBe(1);
    await fixture.admin.query("update communities set status = 'published' where id = $1", [community.id]);
    await archiveCommunity(fixture.db, "owner-e", tenantE, community.id, { archived: true });
    expect(await used("communities")).toBe(0);
  });
});

describe("external blog connections are not social networks", () => {
  it("leaves blog connections out of the social-account count and refuses them on Free", async () => {
    const tenantD = (await createWorkspace(fixture.db, "owner-d", "Plan D")).tenantId;
    // Created as the signed-in owner, as the app creates connections (a trigger requires the creator to be the signed-in person).
    const connect = (platform: string, ref: string) => withTenant(fixture.db, "owner-d", tenantD, "social:connect", (tx) => tx.execute(sql`
      insert into social_connections (tenant_id, id, provider, platform, external_account_ref, credential_envelope, created_by)
      values (${tenantD}::uuid, gen_random_uuid(), 'fake', ${platform}, ${ref}, ${JSON.stringify({ version: 1, keyId: 'synthetic', binding: 'synthetic', iv: 'aa', tag: 'bb', ciphertext: 'cc' })}::jsonb, 'owner-d')`));
    await connect("wordpress", "synthetic-blog");
    await expect(withTenant(fixture.db, "owner-d", tenantD, "plan:read", (tx, id) => requireFeature(tx, id, "externalBlogs"))).rejects.toMatchObject({
      status: 403, details: { reason: "plan_feature", feature: "externalBlogs" },
    });
    await changeMinistryPlan(fixture.db, "owner-d", tenantD, { plan: "starter" });
    await expect(withTenant(fixture.db, "owner-d", tenantD, "plan:read", (tx, id) => requireFeature(tx, id, "externalBlogs"))).resolves.toBeUndefined();
    expect((await getMinistryUsage(fixture.db, "owner-d", tenantD)).meters.socialAccounts.used).toBe(1);
    await connect("instagram", "synthetic-account");
    expect((await getMinistryUsage(fixture.db, "owner-d", tenantD)).meters.socialAccounts.used).toBe(2);
    // Off, fill Starter's two places, on again must not pass Starter's limit for social or external blog connections.
    const deps = depsFor(newFake());
    const rows = await fixture.admin.query("select id, platform from social_connections where tenant_id = $1", [tenantD]);
    const of = (platform: string) => rows.rows.find((row) => row.platform === platform)!.id as string;
    await setConnectionEnabled(fixture.db, "owner-d", tenantD, of("instagram"), false, deps);
    await setConnectionEnabled(fixture.db, "owner-d", tenantD, of("wordpress"), false, deps);
    await connect("facebook", "synthetic-second");
    await connect("linkedin", "synthetic-third");
    await expect(setConnectionEnabled(fixture.db, "owner-d", tenantD, of("instagram"), true, deps)).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit" } });
    await expect(setConnectionEnabled(fixture.db, "owner-d", tenantD, of("wordpress"), true, deps)).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit" } });
    expect((await getMinistryUsage(fixture.db, "owner-d", tenantD)).meters.socialAccounts.used).toBe(2);
  });
});


// A lower limit never removes anything: a ministry at or above it keeps what it has and only cannot add more.
describe("storage and newsletter limits, at and above", () => {
  let tenant: string;
  const asOwner = (meter: MeterId, delta: number) => capacity("owner-limits", tenant, meter, delta);
  const onPlan = (plan: string) => fixture.admin.query(`insert into ministry_plans (tenant_id, plan) values ($1, $2)
    on conflict (tenant_id) do update set plan = excluded.plan`, [tenant, plan]);
  const count = async (table: string) => Number((await fixture.admin.query(`select count(*) as n from ${table} where tenant_id = $1`, [tenant])).rows[0].n);
  // Rows are written straight in, without the records around them: only the meter is under test.
  async function seed(statement: string) {
    const client = await fixture.admin.connect();
    try {
      await client.query("set session_replication_role = replica");
      await client.query(statement, [tenant]);
    } finally { await client.query("reset session_replication_role"); client.release(); }
  }

  beforeAll(async () => {
    tenant = (await createWorkspace(fixture.db, "owner-limits", "Plan C")).tenantId;
    await onPlan("pro");
  });

  it.each([
    ["storageBytes", "files", `insert into files (tenant_id, id, name, mime, size, checksum, key, owner_id, social_upload, status, media_metadata)
      select $1::uuid, id, 'x', 'video/mp4', case when n <= 6 then 4000000000 else 1000000000 end, repeat('a', 64), 'workspaces/' || ($1::uuid)::text || '/files/' || id, 'owner-limits', true, 'ready', '{"width":1,"height":1,"durationMs":1}'::jsonb from (select n, gen_random_uuid() as id from generate_series(1, 7) n) f`],
    ["newsletterSends", "newsletter_deliveries", `insert into newsletter_deliveries (tenant_id, campaign_id, revision, state)
      select $1, gen_random_uuid(), 1, 'accepted' from generate_series(1, 15000)`],
  ] as const)("%s: fills to the limit, then refuses one more; above a smaller plan's limit keeps everything", async (meter, table, rows) => {
    await seed(rows);
    const kept = await count(table);
    expect((await getMinistryUsage(fixture.db, "owner-limits", tenant)).meters[meter]).toMatchObject({ used: planLimit("pro", meter), state: "full" });
    await expect(asOwner(meter, 1)).rejects.toMatchObject({ status: 403, details: { reason: "plan_limit", meter } });
    await expect(asOwner(meter, 0)).resolves.toMatchObject({ used: planLimit("pro", meter) });
    // A larger plan has room again; a smaller one leaves the ministry above its limit, with nothing taken away.
    await onPlan("organization");
    await expect(asOwner(meter, 1)).resolves.toMatchObject({ limit: planLimit("organization", meter) });
    await onPlan("starter");
    await expect(asOwner(meter, 1)).rejects.toMatchObject({ details: { reason: "plan_limit", meter, limit: planLimit("starter", meter) } });
    expect(await count(table)).toBe(kept);
    await onPlan("pro");
  });
});

describe("what the storage meter counts, and the task limit on restore", () => {
  let tenant: string;
  const used = async (meter: MeterId) => (await getMinistryUsage(fixture.db, "owner-meter", tenant)).meters[meter].used;
  async function seed(statement: string) {
    const client = await fixture.admin.connect();
    try {
      await client.query("set session_replication_role = replica");
      await client.query(statement, [tenant]);
    } finally { await client.query("reset session_replication_role"); client.release(); }
  }
  beforeAll(async () => {
    await fixture.db.insert(users).values({ id: "owner-meter", name: "owner-meter", email: "owner-meter@example.invalid" });
    tenant = (await createWorkspace(fixture.db, "owner-meter", "Plan M")).tenantId;
  });

  it("counts every kind of stored file as the storage limit does, but no blocked upload and none never finished", async () => {
    const file = (status: string, days: number, size: number, extra = "") => seed(`insert into files (tenant_id, id, name, mime, size, checksum, key, owner_id, status, visibility, created_at ${extra && ", deleted_at"})
      select $1::uuid, n, 'x', 'text/plain', ${size}, repeat('a', 64), 'workspaces/' || ($1::uuid)::text || '/files/' || n, 'owner-meter', '${status}', 'private', now() - interval '${days} days' ${extra}
      from gen_random_uuid() as n`);
    await file("ready", 400, 1);
    await file("pending", 0, 10);
    await file("pending", 2, 100);
    await file("quarantined", 1, 1000);
    await file("deleted", 1, 10000, ", now()");
    await seed(`insert into community_picture_files (id, tenant_id, community_id, uploader_id, key, name, mime, size, checksum, status)
      select n, $1::uuid, c, 'owner-meter', 'workspaces/' || ($1::uuid)::text || '/communities/' || c || '/picture/' || n, 'x', 'image/png', 100000, repeat('a', 64), 'ready'
      from gen_random_uuid() as n, gen_random_uuid() as c`);
    // Ready, an upload still open today, and the picture.
    expect(await used("storageBytes")).toBe(1 + 10 + 100000);
  });

  it("lets no archived task come back past the limit", async () => {
    const limit = planLimit("free", "tasks") as number;
    const task = await createTask(fixture.db, "owner-meter", tenant, { title: "Archived" });
    const archived = await updateTask(fixture.db, "owner-meter", tenant, task.id, { version: task.version, archived: true });
    await seed(`insert into crm_tasks (tenant_id, title, created_by) select $1::uuid, 't', 'owner-meter' from generate_series(1, ${limit})`);
    expect(await used("tasks")).toBe(limit);
    await expect(updateTask(fixture.db, "owner-meter", tenant, task.id, { version: archived.version, archived: false })).rejects.toMatchObject({ status: 403, details: { meter: "tasks" } });
    await expect(createTask(fixture.db, "owner-meter", tenant, { title: "One more" })).rejects.toMatchObject({ status: 403 });
    expect(await used("tasks")).toBe(limit);
  });
});
