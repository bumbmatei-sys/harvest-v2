import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
import { qaSeedTarget } from "../../src/server/qa-preview-gate";
import { createTestKeyProvider, useKeyProvider } from "../../src/server/connect-key-provider";
import { FakeProvider } from "../../src/server/social/fake-provider";
import { socialPlatforms } from "../../src/lib/social/platforms";
import { publicLanding } from "../../src/server/catalog-landing";
import { listPosts } from "../../src/server/community-forum";
import { readCommunityPoints } from "../../src/server/community-points";
import { getPublicBio } from "../../src/server/link-in-bio";
import { listExternalBlogs } from "../../src/server/external-blog";
import { publicMinistryProfile } from "../../src/server/ministry-profile";
import { paymentAccount } from "../../src/server/ministry-payments/service";
import { getCampaign, listCampaigns } from "../../src/server/newsletter-campaigns/campaigns";
import { newsletterStatistics } from "../../src/server/newsletter-campaigns/statistics";
import { estimateRecipients } from "../../src/server/newsletter-campaigns/recipients";
import { getVolunteerRoster } from "../../src/server/volunteer-roster";
import { listGivingMethods } from "../../src/server/ways-to-give";
import { storageMock } from "../storage-mock";
import { previewMedia } from "../../scripts/qa-preview-media";
import { listContacts } from "../../src/server/contacts";
import { withTenant } from "../../src/server/tenancy";
import { QA_SOCIAL_CREDENTIAL, qaPeople, seedQaPreview } from "../../scripts/qa-preview-seed-data";

let f: Awaited<ReturnType<typeof testDatabase>>;
let storage: Awaited<ReturnType<typeof storageMock>>;
const fake = new FakeProvider({ validSecret: QA_SOCIAL_CREDENTIAL, accounts: socialPlatforms.map((platform) => ({ platform, accountRef: `test-${platform}`, displayName: `Test ${platform}` })) });
const social = { enabled: true, provider: () => fake, now: () => new Date() };
const count = async (table: string) => (await f.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n as number;

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "1");
  vi.stubEnv("HARVEST_NEWSLETTER_SUPPRESSION_KEYS", JSON.stringify(["45".repeat(32)]));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected_network"));
  useKeyProvider(createTestKeyProvider({ keys: () => ({ "test-1": "45".repeat(32) }), current: "test-1" }));
  f = await testDatabase({ migrationOwner: true });
  storage = await storageMock();
}, 120_000);
afterAll(async () => { useKeyProvider(null); vi.restoreAllMocks(); vi.unstubAllEnvs(); await storage?.close(); await f?.close(); });

it("accepts the embedded test database only as a test target", () => {
  expect(qaSeedTarget({ HARVEST_ENV: "test", DATABASE_URL: f.appURL }).stage).toBe("test");
  expect(() => qaSeedTarget({ HARVEST_ENV: "production", DATABASE_URL: f.appURL })).toThrow("QA_SEED_ENV_REFUSED");
  expect(() => qaSeedTarget({ HARVEST_ENV: "staging", DATABASE_URL: f.appURL })).toThrow("QA_SEED_TARGET_REFUSED");
});

it("seeds every area through the services, twice with the same result, with audits and no network", async () => {
  const options = { social, media: previewMedia(storage.config), newsletterWorker: f.workerPool };
  const first = await seedQaPreview(f.db, options);
  expect(first).toEqual({
    ministries: 3, people: 12, contacts: 18, communities: 2, members: 10, posts: 9, comments: 16, chatMessages: 12, campaigns: 2, tasks: 8, milestones: 2,
    events: 2, fundraisers: 2, pledges: 6, gifts: 4, newsletterLists: 3, subscribers: 14, socialConnections: 2, socialDrafts: 2, social: "seeded",
  });
  const audits = await count("audit_logs");
  const roles = await count("volunteer_roles"), placements = await count("volunteers");
  expect(await seedQaPreview(f.db, options)).toEqual(first);
  // A rerun writes nothing new, not even an audit row or a duplicate campaign role or placement.
  expect(await count("audit_logs")).toBe(audits);
  expect(await count("volunteer_roles")).toBe(roles);
  expect(await count("volunteers")).toBe(placements);
  expect(await count("users")).toBe(12);
  expect(await count("community_dm_messages")).toBe(2);
  expect((await f.admin.query("select count(*)::int as n from users where email !~ '^[0-9a-f-]{36}@example[.]invalid$'")).rows[0].n).toBe(0);
  expect((await f.admin.query("select count(*)::int as n from contacts where name !~ '^QA Contact '")).rows[0].n).toBe(0);
  expect(JSON.stringify((await f.admin.query("select * from contacts")).rows)).not.toMatch(/@(?!example[.]invalid)[a-z0-9.-]+[.][a-z]{2,}/i);
  // Real flows leave their audit trail: ministries, members, contacts, consent, posts, campaigns, gifts.
  const actions = (await f.admin.query("select distinct action from audit_logs")).rows.map((row) => row.action as string);
  expect(actions).toEqual(expect.arrayContaining(["workspace.create", "member.add", "campaign.draft.create", "campaign.task.create"]));
  const owner = qaPeople[0].id, member = qaPeople[2].id;
  const [{ tenant, community }] = (await f.admin.query(
    "select tenant_id as tenant, id as community from communities where slug = 'qa-preview-church-circle'",
  )).rows;
  const points = await readCommunityPoints(f.db, member, tenant, community, "all");
  expect(points.settings.thresholds).toEqual([5, 15, 40]);
  expect(points.leaderboard).toContainEqual(expect.objectContaining({ userId: member, level: expect.any(Number), points: expect.any(Number) }));
  expect(points.leaderboard.find((row) => row.userId === member)?.points).toBeGreaterThan(0);
  expect(points.challenges).toEqual([expect.objectContaining({ title: "QA Preview: share a weekly reflection", joinedAt: expect.any(String) })]);
  const shiftDays = async () => (await f.admin.query("select min(service_date)::text as first, max(service_date)::text as last from volunteer_slots where tenant_id=$1 and title like 'QA Preview %'", [tenant])).rows[0] as { first: string; last: string };
  const days = await shiftDays();
  const roster = await getVolunteerRoster(f.db, owner, tenant, { from: days.first, to: days.last });
  // Campaign departments join the shared Volunteers roster next to the two manual roles.
  expect(roster.roles.filter((role) => !role.campaignId)).toHaveLength(2);
  expect(roster.roles.filter((role) => role.campaignId).map((role) => role.department).sort()).toEqual([
    "campaign_leadership", "finance_fundraising", "logistics_equipment", "marketing_media",
    "security_medical", "transportation_hospitality", "volunteers", "worship_production",
  ]);
  expect(roster.slots).toHaveLength(2);
  expect(roster.requests).toHaveLength(1);
  expect((await publicMinistryProfile(f.db, tenant)).locations).toHaveLength(2);
  expect((await paymentAccount(f.db, owner, tenant)).account).toMatchObject({ status: "disconnected", chargesEnabled: false, payoutsEnabled: false });
  expect(await publicLanding(f.db, "qa-preview-prayer-practice")).toMatchObject({ price: { cents: 1900, oldCents: 2900 }, rating: { count: 2 } });
  const forum = await listPosts(f.db, member, "qa-preview-church-circle");
  expect(forum.posts.find((post) => post.title === "Highlights from the neighborhood welcome day")?.postDetails).toMatchObject({
    feeling: "grateful", location: "Riverside Hall, Sampleton",
    photos: [expect.objectContaining({ name: "north-chapel.png" }), expect.objectContaining({ name: "riverside-hall.png" })],
    linkedItems: [expect.objectContaining({ available: true, kind: "course" })],
  });
  expect((await listGivingMethods(f.db, owner, tenant)).map((method) => [method.kind, method.enabled])).toEqual([["paypal", false], ["bank_transfer", false]]);
  expect((await listExternalBlogs(f.db, owner, tenant, social)).destinations).toContainEqual(expect.objectContaining({ title: "Community announcements" }));
  const bio = await getPublicBio(f.db, "qa-preview-church");
  expect(bio?.tabs.map((tab) => [tab.label, tab.blocks[0]?.type])).toEqual([["Welcome", "countdown"], ["Gallery", "gallery"]]);
  expect(await count("bio_files")).toBe(3);
  expect(await count("community_files")).toBe(2);
  const campaigns = (await listCampaigns(f.db, owner, tenant, {})).items;
  expect(campaigns.map((item) => item.name).sort()).toEqual(["QA Preview July newsletter", "QA Preview volunteer update"]);
  for (const campaign of campaigns) {
    const draft = await getCampaign(f.db, owner, tenant, campaign.id);
    expect(await estimateRecipients(f.db, owner, tenant, draft.selection)).toMatchObject({ eligible: 6 });
    if (campaign.name.includes("July")) {
      expect(await newsletterStatistics(f.db, owner, tenant, { campaignId: campaign.id })).toMatchObject({ totals: { sends: 6 } });
    }
  }
  expect(fetch).not.toHaveBeenCalled();
  // More than a year later a run still finds the same shifts and makes no more.
  await f.admin.query("update volunteer_slots set service_date = service_date - 500, starts_at = starts_at - interval '500 days', ends_at = ends_at - interval '500 days' where tenant_id=$1", [tenant]);
  await seedQaPreview(f.db, { storage: storage.adapter, social });
  expect((await f.admin.query("select count(*)::int as n from volunteer_slots where tenant_id=$1", [tenant])).rows[0].n).toBe(2);
  // Without social deps the social step is skipped and reported so.
  expect((await seedQaPreview(f.db)).social).toBe("skipped");
}, 180_000);

it("keeps each fake ministry isolated by row-level security", async () => {
  const { rows } = await f.admin.query("select tenant_id, created_by, name from workspaces order by name");
  expect(rows.map((row) => row.name)).toEqual(["QA Preview Church", "QA Preview Evangelist", "QA Preview Nonprofit"]);
  const [church, evangelist] = rows;
  // The evangelist's owner is not a member of the church: the service refuses and direct SQL in their own tenant sees nothing of the church.
  await expect(listContacts(f.db, evangelist.created_by, church.tenant_id)).rejects.toMatchObject({ status: 403 });
  const leaked = await withTenant(f.db, evangelist.created_by, evangelist.tenant_id, "contacts:read", (tx) =>
    tx.execute<{ n: number }>(sql`select count(*)::int as n from public.contacts where tenant_id = ${church.tenant_id}::uuid`));
  expect(leaked.rows[0].n).toBe(0);
  const own = await withTenant(f.db, evangelist.created_by, evangelist.tenant_id, "contacts:read", (tx) => tx.execute<{ n: number }>(sql`select count(*)::int as n from public.contacts`));
  expect(own.rows[0].n).toBe(6);
  // The church viewer reads but cannot write campaigns.
  const viewer = qaPeople[3].id;
  await expect(withTenant(f.db, viewer, church.tenant_id, "campaigns:write", async () => 1)).rejects.toMatchObject({ status: 403 });
});

it("refuses an owner or superuser connection and a database holding a real-looking account", async () => {
  await expect(seedQaPreview(drizzle(f.admin, { schema }))).rejects.toThrow("QA_SEED_ROLE_REFUSED");
  await f.admin.query("insert into users(id,name,email) values ('real-looking','Not synthetic','someone@gmail.com')");
  await expect(seedQaPreview(f.db)).rejects.toThrow("QA_SEED_NON_SYNTHETIC_USERS");
  await f.admin.query("delete from users where id='real-looking'");
});

it("runs as the npm command against the test database and prints only counts", async () => {
  const run = (env: Record<string, string>) => promisify(execFile)("npx", ["tsx", "--import", "./scripts/server-only-node.mjs", "scripts/qa-preview-seed.ts"], {
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env } as unknown as NodeJS.ProcessEnv, timeout: 120_000 });
  // CRM people are sealed (the CRM encryption migration): the command gets the same test-only CRM keys as this process.
  const { stdout } = await run({ HARVEST_ENV: "test", DATABASE_URL: f.appURL, HARVEST_CONNECT_TEST_KEY: "45".repeat(32),
    CRM_CONTACT_KEK_V1: process.env.CRM_CONTACT_KEK_V1!, CRM_LOOKUP_KEY_V1: process.env.CRM_LOOKUP_KEY_V1! });
  expect(JSON.parse(stdout)).toMatchObject({ ministries: 3, people: 12, contacts: 18, posts: 9, chatMessages: 12, campaigns: 2, social: "seeded", socialDrafts: 2 });
  expect(stdout).not.toContain("example.invalid");
  await expect(run({ HARVEST_ENV: "production", DATABASE_URL: f.appURL })).rejects.toMatchObject({ stderr: "QA_SEED_ENV_REFUSED\n" });
}, 180_000);
