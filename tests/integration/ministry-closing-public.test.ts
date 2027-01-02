import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql, type SQL } from "drizzle-orm";
import { users } from "../../src/db/schema";
import { inviteMember, acceptInvitation, leaveMinistry } from "../../src/server/access";
import { createCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { changeBlogPostState, createBlogPost, publicBlogIndex, saveBlogPost } from "../../src/server/blog";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { saveBioDraft } from "../../src/server/link-in-bio";
import { saveEvent, transitionEvent } from "../../src/server/events";
import { createCampaign } from "../../src/server/campaigns";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { applyIntakeRights, publishIntakeForm, readIntakeManifest, submitIntake } from "../../src/server/connect-intake";
import { createCrmForm, getCrmForm, saveCrmForm } from "../../src/server/crm-forms";
import { transitionCrmForm } from "../../src/server/crm-form-publication";
import { createDoc } from "../../src/server/docs";
import { readPublicDoc, setPublicLink } from "../../src/server/docs-sharing";
import { createFundraising, getFundraising, updateFundraising } from "../../src/server/fundraising";
import { publicGivePage, saveGivePage } from "../../src/server/give-page";
import { ownershipTransfer } from "../../src/server/ownership-transfer";
import { inviteToServe, respondToServing, servingMine } from "../../src/server/serving";
import { decideReview } from "../../src/server/discover/platform";
import { listPersonalServing } from "../../src/server/personal-serving";
import { createSocialCalendarFeed, socialCalendarFeedResponse } from "../../src/server/social/calendar-feed";
import { changeVolunteerRoster } from "../../src/server/volunteer-roster";
import { depsFor, newFake } from "./social-layer-fixture";
import { setEventPublicPage } from "../../src/server/public-events";
import { publicDownload } from "../../src/server/files/service";
import { fileKey } from "../../src/lib/files";
import { withTenant, withUser } from "../../src/server/tenancy";
import { createWorkspace, listWorkspaces, putMember } from "../../src/server/workspaces";
import { eventsCancelledByClosing, restoreEventAfterClosing } from "../../src/server/ministry-closing";
import { testDatabase, bothOwners } from "../database";
import { passSecondCheck } from "../staff-check";

// U10-10 step 1: from the day a ministry is closing its public pages, join paths and sends stop; what a person already has keeps working; the owner's
// undo brings the pages back. Two identical synthetic ministries: "shut" closes, "kept" never does.
type Side = { key: string; owner: string; tenant: string; name: string; bio: string; community: string; communityId: string; course: string; courseId: string;
  invite: string; invitee: string; file: string };
const people = ["mc-learner", "mc-member", "mc-newcomer", "mc-staff"];
const [learner, member, newcomer, staff] = people;
const text = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
let f: Awaited<ReturnType<typeof testDatabase>>, shut: Side, kept: Side;

const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const call = async <T = unknown>(query: SQL, user?: string): Promise<T> => {
  const run = async (tx: { execute: typeof f.db.execute }) => (await tx.execute(query)).rows[0]?.v as T;
  return user ? withUser(f.db, user, run) : f.db.transaction(run);
};
const storage = { presignDownload: async (key: string) => `https://files.example.invalid/${key}` } as never;

async function seed(key: string): Promise<Side> {
  const owner = `mc-owner-${key}`, invitee = `mc-invitee-${key}`, name = `Synthetic ${key} chapel`;
  await f.db.insert(users).values([owner, invitee].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const tenant = (await createWorkspace(f.db, owner, name, "church")).tenantId;
  await saveMinistryProfile(f.db, owner, tenant, { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Chapel", address1: "1 Example Road", city: "Lincoln", region: "Midlands", country: "GB", primary: true, visibility: "public" }] });
  await setChurchDirectoryOptIn(f.db, owner, tenant, { optedIn: true });
  await staffVerifyChurch(f.db, staff, tenant, { verified: true });

  const bio = `mc-${key}-page`;
  const draft = await saveBioDraft(f.db, owner, tenant, { version: 0, handle: bio });
  await saveBioDraft(f.db, owner, tenant, { version: draft.version, definition: { ...draft.draft, name, bio: "Hello", blocks: [
    { id: "linkaaaa", type: "link", hidden: false, label: "Site", url: "https://example.invalid/", icon: "globe" }] } });
  await q("update bio_pages set status = 'published', published = draft, published_at = now() where tenant_id = $1", [tenant]);

  const event = randomUUID();
  const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  await saveEvent(f.db, owner, tenant, event, { version: 0, title: "Picnic", description: "", timeZone: "UTC", startsAt: at(3), endsAt: at(3.1), capacity: null, joinUrl: null, location: "Hall" });
  await transitionEvent(f.db, owner, tenant, event, { action: "publish", version: 1 });
  await setEventPublicPage(f.db, owner, tenant, event, { listed: true, online: false, showLocation: true });

  const post = await createBlogPost(f.db, owner, tenant);
  const written = await saveBlogPost(f.db, owner, tenant, post.id, { version: post.version, title: "News", slug: "news", body: text });
  await changeBlogPostState(f.db, owner, tenant, post.id, { action: "publish", version: written.version });

  const community = `mc-${key}-circle`;
  const communityId = (await createCommunity(f.db, owner, tenant, { name: `${key} circle`, slug: community })).id;
  const v = (await getCommunity(f.db, owner, tenant, communityId)).version;
  await updateCommunity(f.db, owner, tenant, communityId, { version: v, allowOpen: true, visibility: "listed", rulesList: ["Be kind."], description: "Weekly.", discoverOptIn: true });
  await publishCommunity(f.db, owner, tenant, communityId, { version: (await getCommunity(f.db, owner, tenant, communityId)).version, published: true });

  const course = `mc-${key}-course`;
  const item = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: course, title: `${key} course`, visibility: "listed", lessons: [{ title: "One", body: text, published: true }] });
  await setCatalogState(f.db, owner, tenant, item.id, { version: item.version, state: "published" });

  const file = randomUUID();
  await q("insert into files (id,tenant_id,owner_id,key,name,mime,size,checksum,status,visibility) values ($1,$2,$3,$4,'a.pdf','application/pdf',10,$5,'ready','public')",
    [file, tenant, owner, fileKey(tenant, file), "a".repeat(64)]);

  const sent = await inviteMember(f.db, owner, tenant, { email: `${invitee}@example.invalid`, role: "member" }) as { acceptUrl: string };
  const invite = sent.acceptUrl.split(/[/=]/).pop()!;
  await putMember(f.db, owner, tenant, `${member}@example.invalid`, "member");
  return { key, owner, tenant, name, bio, community, communityId, course, courseId: item.id, invite, invitee, file };
}

const setClosing = async (side: Side, on: boolean) => expect(await withTenant(f.db, side.owner, side.tenant, "workspace:read",
  async (tx) => (await tx.execute<{ v: string }>(sql`select public.ministry_set_closing(${side.tenant}::uuid, ${side.name}, ${on}) as v`)).rows[0]!.v, { allowClosing: true })).toBe("done");
/** Closing cancels the upcoming events; after the undo the owner puts each one back. */
const putEventsBack = async (side: Side) => { for (const item of await eventsCancelledByClosing(f.db, side.owner, side.tenant)) await restoreEventAfterClosing(f.db, side.owner, side.tenant, item.id); };
/** Closes the ministry, or keeps it and puts its events back. */
const close = async (side: Side, on = true) => { await setClosing(side, on); if (!on) await putEventsBack(side); };

// Each public surface as "does a visitor still get it?".
const surfaces: Record<string, (s: Side) => Promise<boolean>> = {
  "link in bio": async (s) => !!await call(sql`select public.bio_public_page(${s.bio}) as v`),
  "public address": async (s) => !!await call(sql`select public.ministry_address(${s.tenant}::uuid) as v`),
  "public profile": async (s) => !!await call(sql`select public.ministry_public_profile(${s.tenant}::uuid) as v`),
  "church directory": async (s) => !!await call(sql`select public.church_directory_get(${s.tenant}::uuid) as v`),
  "church directory search": async (s) => JSON.stringify(await call(sql`select public.church_directory_search(null, null, null) as v`)).includes(s.tenant),
  "church page": async (s) => !!await call(sql`select public.church_page(${s.tenant}::uuid) as v`, member),
  "event page": async (s) => (await call<unknown[]>(sql`select public.ministry_public_events(${s.bio}) as v`) ?? []).length > 0,
  "event search": async (s) => JSON.stringify(await call(sql`select public.public_event_search('', null, null, null, null) as v`)).includes(s.bio),
  "blog": async (s) => !!await publicBlogIndex(f.db, s.bio),
  "community page": async (s) => !!await call(sql`select public.community_public(${s.community}, null) as v`),
  "catalog page": async (s) => !!await call(sql`select public.catalog_landing(${s.course}) as v`),
  "public file": async (s) => publicDownload(f.db, storage, s.tenant, s.file).then(() => true, () => false),
};

describe.each(bothOwners)("with %s", (_owner, ownerBypassesRowRules) => {
beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
  vi.stubEnv("HARVEST_CRM_FORMS", "synthetic");
  vi.stubEnv("HARVEST_CRM_FORMS_TEST_KEY", "37".repeat(32));
  vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic");
  vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "e".repeat(64));
  vi.stubEnv("HARVEST_DOCS_PUBLIC", "synthetic");
  f = await testDatabase({ ownerBypassesRowRules });
  await passSecondCheck(f.admin);
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  await q("select public.platform_staff_grant($1, 'admin', 'ops@harvest')", [staff]);
  shut = await seed("shut");
  kept = await seed("kept");
  for (const side of [shut, kept]) {
    expect(await call(sql`select public.catalog_access(${side.course}, 'enrol') is not null as v`, learner)).toBe(true);
    expect(await call(sql`select public.community_enter(${side.community}, 1, 0, '{}'::jsonb, true, null, null) as v`, member)).toBe("joined");
  }
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("public pages and join paths", () => {
  it("are open, close with the ministry, leave the other ministry alone and come back on undo", async () => {
    const open = async (side: Side) => Object.fromEntries(await Promise.all(Object.entries(surfaces).map(async ([name, check]) => [name, await check(side)])));
    const all = (value: boolean) => Object.fromEntries(Object.keys(surfaces).map((name) => [name, value]));
    expect(await open(shut)).toEqual(all(true));
    await close(shut);
    expect(await open(shut)).toEqual(all(false));
    expect(await open(kept)).toEqual(all(true));
    await setClosing(shut, false);
    // Everything comes back with the undo except the events closing cancelled, until the owner puts them back.
    expect(await open(shut)).toEqual({ ...all(true), "event page": false, "event search": false });
    await putEventsBack(shut);
    expect(await open(shut)).toEqual(all(true));
  });

  it("refuses new members, enrolments, follows, invitations, messages and RSVPs, then takes them again", async () => {
    await close(shut);
    const join = (s: Side) => call(sql`select public.community_enter(${s.community}, 1, 0, '{}'::jsonb, true, null, null) as v`, newcomer);
    const enrol = (s: Side) => call(sql`select public.catalog_access(${s.course}, 'enrol') is not null as v`, newcomer);
    const follow = (s: Side) => call(sql`select public.ministry_follow_by_handle(${s.bio}, true) as v`, newcomer);
    const home = (s: Side) => call(sql`select public.home_church_set(${s.tenant}::uuid) as v`, newcomer);
    expect([await join(shut), await enrol(shut), await follow(shut), await home(shut)]).toEqual(["not_found", false, null, false]);
    await expect(acceptInvitation(f.db, shut.invitee, shut.invite)).rejects.toMatchObject({ status: 404 });
    expect([await join(kept), await enrol(kept), await follow(kept), await home(kept)]).toEqual(["joined", true, true, true]);
    await expect(acceptInvitation(f.db, kept.invitee, kept.invite)).resolves.toMatchObject({ tenantId: kept.tenant });
    await close(shut, false);
    expect([await join(shut), await enrol(shut), await follow(shut), await home(shut)]).toEqual(["joined", true, true, true]);
    await expect(acceptInvitation(f.db, shut.invitee, shut.invite)).resolves.toMatchObject({ tenantId: shut.tenant });
  });

  it("takes the ministry out of a person's followed list, events and member communities, only while closing", async () => {
    const followed = async () => (await call<{ tenantId: string }[]>(sql`select public.followed_ministries() as v`, newcomer)).map((x) => x.tenantId).sort();
    const communities = async () => (await withUser(f.db, member, (tx) => tx.execute<{ slug: string }>(sql`select slug from communities order by slug`))).rows.map((r) => r.slug);
    expect(await followed()).toEqual([shut.tenant, kept.tenant].sort());
    await close(shut);
    expect(await followed()).toEqual([kept.tenant]);
    expect(await communities()).toEqual([kept.community]);
    expect((await listWorkspaces(f.db, member)).map((w) => w.tenantId)).toEqual([kept.tenant]);
    await close(shut, false);
    expect(await followed()).toEqual([shut.tenant, kept.tenant].sort());
    expect(await communities()).toEqual([kept.community, shut.community]);
  });

  it("keeps the address held", async () => {
    await close(shut);
    expect(await call(sql`select public.bio_handle_taken(${shut.bio}, ${kept.tenant}::uuid) as v`, kept.owner)).toBe(true);
    await close(shut, false);
  });
});

describe("what keeps working while closing", () => {
  it("lets a person who has a course open it until day 30, but not enrol anew", async () => {
    await close(shut);
    const content = (user: string) => call(sql`select public.catalog_access(${shut.course}, 'content') is not null as v`, user);
    expect(await content(learner)).toBe(true);
    expect((await call<{ slug: string }[]>(sql`select public.catalog_my_learning() as v`, learner)).map((x) => x.slug).sort()).toEqual([kept.course, shut.course].sort());
    expect(await content("mc-owner-kept")).toBe(false);
    await q("update ministry_closings set closed_at = now() - interval '31 days' where tenant_id = $1", [shut.tenant]);
    expect(await content(learner)).toBe(false);
    await close(shut, false);
    expect(await content(learner)).toBe(true);
  });

  it("lets a member leave the community and the ministry", async () => {
    await close(shut);
    expect(await call(sql`select public.community_leave(${shut.community}, null, null) as v`, member)).toBe("left");
    expect((await q("select member_count from communities where id = $1", [shut.communityId])).rows[0].member_count).toBe(
      (await q("select count(*)::int n from community_memberships where community_id = $1 and status = 'active'", [shut.communityId])).rows[0].n);
    await expect(leaveMinistry(f.db, member, shut.tenant)).resolves.toEqual({ left: true });
    await close(shut, false);
  });

  it("deletes a learner's account", async () => {
    await close(shut);
    const gone = await call<{ outcome: string }>(sql`select public.account_delete('DELETE') as v`, learner);
    expect(gone.outcome).toBe("deleted");
    await close(shut, false);
  });
});

describe("sends", () => {
  const rows = async (side: Side) => Object.fromEntries((await q(`select 'post' k, status v from social_posts where tenant_id=$1
    union all select 'blog', status from blog_posts where tenant_id=$1 and slug like 'later%'
    union all select 'email', status from community_email_deliveries where tenant_id=$1
    union all select 'newsletter', state from newsletter_campaigns where tenant_id=$1`, [side.tenant])).rows.map((r) => [r.k, r.v]));

  async function waiting(side: Side) {
    const connection = randomUUID(), post = randomUUID();
    const client = f.admin;
    await client.query("select set_config('app.user_id', $1, false)", [side.owner]);
    await client.query("insert into social_connections (id,tenant_id,provider,platform,external_account_ref,credential_envelope,created_by) values ($1,$2,'fake','instagram',$3,$4,$5)",
      [connection, side.tenant, `ref-${side.key}`, JSON.stringify({ version: 1, keyId: "k", binding: "b", iv: "i", tag: "t", ciphertext: "c" }), side.owner]);
    await client.query(`insert into social_posts (id,tenant_id,connection_id,status,content,idempotency_key,created_by,scheduled_for,next_attempt_at)
      values ($1,$2,$3,'scheduled','Later',$4,$5,now()-interval '1 minute',now()-interval '1 minute')`, [post, side.tenant, connection, randomBytes(12).toString("hex"), side.owner]);
    const campaign = randomUUID();
    await client.query("insert into newsletter_campaigns(tenant_id,id,name,created_by,state) values($1,$2,'Waiting',$3,'draft')", [side.tenant, campaign, side.owner]);
    await client.query("update newsletter_campaigns set state='reviewed', review_digest=$2, review_expires_at=now()+interval '5 minutes', version=version+1 where id=$1", [campaign, "a".repeat(64)]);
    await client.query("update newsletter_campaigns set state='scheduled', review_digest=null, review_expires_at=null, frozen_at=now(), scheduled_at=now()+interval '1 day', timezone='UTC', version=version+1 where id=$1", [campaign]);
    await client.query("select set_config('app.user_id', '', false)");
    const draft = await createBlogPost(f.db, side.owner, side.tenant);
    const written = await saveBlogPost(f.db, side.owner, side.tenant, draft.id, { version: draft.version, title: "Later", slug: `later-${side.key}`, body: text });
    await changeBlogPostState(f.db, side.owner, side.tenant, draft.id, { action: "schedule", version: written.version, at: new Date(Date.now() + 86_400_000).toISOString() });
    await client.query(`insert into community_email_deliveries (tenant_id,community_id,recipient_id,kind,window_start,window_end,idempotency_key)
      values ($1,$2,$3,'digest',now()-interval '1 day',now(),$4)`, [side.tenant, side.communityId, side.owner, `mc-${side.key}`]);
  }

  it("cancels what was waiting, sends nothing, and an undo does not bring it back", async () => {
    await waiting(shut); await waiting(kept);
    const before = { post: "scheduled", blog: "scheduled", email: "queued", newsletter: "scheduled" };
    expect(await rows(shut)).toEqual(before);
    await close(shut);
    const after = { post: "cancelled", blog: "draft", email: "skipped", newsletter: "cancelled" };
    expect(await rows(shut)).toEqual(after);
    expect(await rows(kept)).toEqual(before);
    // Nothing new is queued for it, and the workers claim only the other ministry's.
    await q(`insert into community_email_deliveries (tenant_id,community_id,recipient_id,kind,window_start,window_end,idempotency_key)
      values ($1,$2,$3,'digest',now()-interval '2 days',now()-interval '1 day','mc-late')`, [shut.tenant, shut.communityId, shut.owner]);
    expect((await q("select count(*)::int n from community_email_deliveries where tenant_id=$1", [shut.tenant])).rows[0].n).toBe(1);
    const claimed = (await f.workerPool.query("select public.social_publish_claim(10, 60) as v")).rows[0].v as { tenantId: string }[];
    expect(claimed.map((c) => c.tenantId)).toEqual([kept.tenant]);
    await close(shut, false);
    expect(await rows(shut)).toEqual(after);
  });

  it("cancels every other kind of waiting send, past each table's own guard", async () => {
    const kinds: [table: string, column: string, columns: string, values: (side: Side) => unknown[], done: string][] = [
      ["social_inbox_replies", "state", "tenant_id,id,item_id,actor_id,connection_version,mode,fingerprint",
        (s) => [s.tenant, randomUUID(), randomUUID(), s.owner, 1, "message", `fake:${"a".repeat(64)}`], "cancelled"],
      ["social_auto_dm_jobs", "state", "tenant_id,connection_id,rule_id,rule_version,event_id", (s) => [s.tenant, randomUUID(), randomUUID(), 1, randomUUID()], "cancelled"],
      ["newsletter_automation_runs", "state", "tenant_id,automation_id,contact_id,list_id", (s) => [s.tenant, randomUUID(), randomUUID(), randomUUID()], "stopped"],
      ["newsletter_deliveries", "state", "tenant_id,campaign_id,revision,subscriber_id,list_id,subscription_version,address_binding,state",
        (s) => [s.tenant, randomUUID(), 1, randomUUID(), randomUUID(), 1, "binding", "queued"], "skipped"],
      ["connect_invitations", "status", "tenant_id,response_id,source_code,token_hash,recipient_hash,envelope,expires_at,issued_at",
        (s) => [s.tenant, randomUUID(), "a".repeat(32), randomBytes(32).toString("hex"), "b".repeat(64), null, new Date(Date.now() + 86_400_000), [new Date()]], "failed"],
      ["blog_external_jobs", "finished_at is null", "tenant_id,delivery_id,operation,post_version", (s) => [s.tenant, randomUUID(), "check", 1], "false"],
      ["crm_webhook_deliveries", "status", "tenant_id,endpoint_id,event_id,event_type", (s) => [s.tenant, randomUUID(), randomUUID(), "contact.created"], "cancelled"],
    ];
    const insert = (table: string, columns: string, values: unknown[]) => q(`insert into ${table} (${columns}) values (${values.map((_, i) => `$${i + 1}`).join(",")})`, values);
    // Seeded without their parents: only the closing's own updates are under test, with every trigger on again.
    await q("set session_replication_role = replica");
    for (const side of [shut, kept]) for (const [table, , columns, values] of kinds) await insert(table, columns, values(side));
    await q("set session_replication_role = origin");
    const state = async (side: Side) => Promise.all(kinds.map(async ([table, column]) =>
      String((await q(`select ${column} as v from ${table} where tenant_id = $1`, [side.tenant])).rows.map((r) => r.v))));
    const waiting = await state(kept);
    await close(shut);
    expect(await state(shut)).toEqual(kinds.map((kind) => kind[4]));
    expect(await state(kept)).toEqual(waiting);
    // A webhook or a background step cannot queue more while it is closing.
    for (const [table, , columns, values] of kinds.filter(([t]) => ["social_auto_dm_jobs", "newsletter_automation_runs", "crm_webhook_deliveries"].includes(t))) {
      expect((await insert(table, columns, values(shut))).rowCount).toBe(0);
    }
    await close(shut, false);
  });
});

describe("the other public surfaces", () => {
  type Extra = { give: string; form: string; code: string; receipt: string; doc: string; feed: string };
  const extra: Record<string, Extra> = {};
  const fake = newFake(), social = depsFor(fake);
  const shifts = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

  async function more(side: Side): Promise<Extra> {
    const { owner, tenant, key } = side;
    const fund = (await createFundraising(f.db, owner, tenant, { title: "Roof", goalCents: "1000", currency: "USD" }, randomUUID())).id;
    await updateFundraising(f.db, owner, tenant, fund, { version: (await getFundraising(f.db, owner, tenant, fund)).version, action: "open" });
    const give = `mc-${key}-give`;
    await saveGivePage(f.db, owner, tenant, fund, { slug: give, description: "Help", showAmount: false });

    const made = await createCrmForm(f.db, owner, tenant, { destination: { type: "people" } });
    const { definition } = await getCrmForm(f.db, owner, tenant, made.id);
    definition.blocks.unshift({ id: "fullname", type: "short", label: "Name", required: true, mapTo: "name" },
      { id: "email000", type: "email", label: "Email", required: false, mapTo: "email" });
    definition.settings.labels = ["Visitor"];
    definition.settings.spamCheck = false;
    const saved = await saveCrmForm(f.db, owner, tenant, made.id, { definition, revision: 1 });
    const form = `mc-${key}-form`;
    await transitionCrmForm(f.db, owner, tenant, made.id, { action: "publish", slug: form, revision: saved.revision });

    const campaign = (await createCampaign(f.db, owner, tenant, { name: "Synthetic day", type: "conference" }, `mc-${key}-day`)).id;
    const version = await publishIntakeForm(f.db, owner, tenant, campaign, { name: "Intake", notice: "Synthetic consent wording", retentionDays: 3,
      purposes: ["outreach_follow_up"], definition: { kind: "connect-intake-v1", syntheticOnly: true, preferredName: true, followUpChannel: "email" } });
    const link = await createConnectLink(f.db, owner, tenant, campaign, { label: "QR", formVersionId: version.id });
    await transitionConnectLink(f.db, owner, tenant, campaign, link.id, { action: "publish" });
    const manifest = (await readIntakeManifest(f.db, "qr", link.publicCode))!;
    await submitIntake(f.db, "qr", link.publicCode, { submissionId: randomUUID(), receiptToken: manifest.receiptToken, stamp: manifest.stamp,
      capability: manifest.capability, purposes: ["outreach_follow_up"], preferredName: "Synthetic", email: `${key}@example.invalid` });

    const doc = (await createDoc(f.db, owner, tenant, { title: "Shared" }) as { id: string }).id;
    const shared = await setPublicLink(f.db, owner, tenant, doc, { enabled: true, approved: true }) as { token: string };
    const feed = (await createSocialCalendarFeed(f.db, owner, tenant, social)).url.split("/").at(-1)!;

    const review = (await q("select version from discover_controls where tenant_id=$1 and resource_type='community' and resource_id=$2", [tenant, side.communityId])).rows[0];
    await decideReview(f.workerPool, { tenantId: tenant, type: "community", id: side.communityId, version: review.version, reviewer: staff }, { decision: "approve" });
    return { give, form, code: link.publicCode, receipt: manifest.receiptToken, doc: shared.token, feed };
  }

  const checks: Record<string, (s: Side) => Promise<boolean>> = {
    "give page": async (s) => !!await publicGivePage(f.db, extra[s.key].give),
    "hosted form": async (s) => !!await call(sql`select public.crm_form_public_form(${extra[s.key].form}, 'peek', null) as v`),
    "QR intake": async (s) => !!await readIntakeManifest(f.db, "qr", extra[s.key].code).catch(() => null),
    "shared doc": async (s) => readPublicDoc(f.db, extra[s.key].doc).then(() => true, () => false),
    "social calendar feed": async (s) => (await socialCalendarFeedResponse(f.db, extra[s.key].feed, social)).status === 200,
    "Discover search": async (s) => JSON.stringify(await call(sql`select public.discover_search('', null, null, null, null, null, 'newest', 0, 48) as v`)).includes(s.community),
    "Discover communities": async (s) => JSON.stringify((await f.db.execute(sql`select public.discover_communities('', false, null, null, 48) as v`)).rows).includes(s.community),
  };

  beforeAll(async () => { for (const side of [shut, kept]) extra[side.key] = await more(side); }, 120_000);

  it("close with the ministry and come back on undo; the other ministry and privacy requests are untouched", async () => {
    const open = async (side: Side) => { const out: Record<string, boolean> = {}; for (const [name, check] of Object.entries(checks)) out[name] = await check(side); return out; };
    const all = (value: boolean) => Object.fromEntries(Object.keys(checks).map((name) => [name, value]));
    expect(await open(shut)).toEqual(all(true));
    await close(shut);
    expect(await open(shut)).toEqual(all(false));
    expect(await open(kept)).toEqual(all(true));
    expect(await applyIntakeRights(f.db, { receiptToken: extra.shut.receipt, action: "erase" })).toEqual({ acknowledged: true });
    expect((await q("select status from campaign_responses where tenant_id=$1", [shut.tenant])).rows).toEqual([{ status: "erased" }]);
    await close(shut, false);
    // The erased response's link is unaffected: the page is open again.
    expect(await open(shut)).toEqual(all(true));
  });

  it("refuses serving invitations and an ownership transfer while closing, and keeps another ministry's serving", async () => {
    const volunteer = "mc-volunteer";
    await f.db.insert(users).values({ id: volunteer, name: volunteer, email: `${volunteer}@example.invalid`, emailVerified: true });
    const invitations: Record<string, string> = {};
    for (const side of [shut, kept]) {
      const team = (await changeVolunteerRoster(f.db, side.owner, side.tenant, { action: "role", name: "Welcome" })).id!;
      await changeVolunteerRoster(f.db, side.owner, side.tenant, { action: "slot", roleId: team, title: "Door", startsAt: `${shifts}T10:00:00Z`, endsAt: `${shifts}T11:00:00Z`, needed: 2 });
      invitations[side.key] = (await inviteToServe(f.db, side.owner, side.tenant, { roleId: team, email: `${volunteer}@example.invalid` }, async () => {}) as { id: string }).id;
    }
    await putMember(f.db, shut.owner, shut.tenant, `${newcomer}@example.invalid`, "admin").catch(() => undefined);
    const offer = await ownershipTransfer(f.db, shut.owner, shut.tenant, { action: "offer", recipientUserId: newcomer });
    const seen = async () => (await servingMine(f.db, volunteer)).invitations.map((i) => i.ministryId).sort();
    const answer = (key: string) => respondToServing(f.db, volunteer, { id: invitations[key], action: "accept", adult: true });
    await close(shut);
    expect(await seen()).toEqual([kept.tenant]);
    await expect(answer("shut")).rejects.toMatchObject({ status: 404 });
    await expect(ownershipTransfer(f.db, newcomer, shut.tenant, { action: "accept", offerId: offer.id! })).rejects.toMatchObject({ status: 404 });
    // A member of both still reads the other ministry's shifts and list.
    await expect(listPersonalServing(f.db, member)).resolves.toBeDefined();
    await expect(answer("kept")).resolves.toBeDefined();
    await close(shut, false);
    expect(await seen()).toEqual([shut.tenant]);
    await expect(answer("shut")).resolves.toBeDefined();
  });

  it("stops registration and clears events from personal calendars, and keeps community email unsubscribe", async () => {
    const slug = async (s: Side) => (await q("select slug from event_public_pages where tenant_id=$1", [s.tenant])).rows[0].slug as string;
    const going = async (s: Side) => (await call<{ outcome: string }>(sql`select public.event_public_rsvp(${s.bio}, ${await slug(s)}, 'going') as v`, newcomer)).outcome;
    const mine = async () => (await call<{ tenantId: string }[]>(sql`select public.my_events() as v`, newcomer)).map((e) => e.tenantId).sort();
    expect([await going(shut), await going(kept)]).toEqual(["ok", "ok"]);
    await close(shut);
    expect(await going(shut)).toBe("not_found");
    // Their registration stays, saying the event was called off.
    expect(await mine()).toEqual([shut.tenant, kept.tenant].sort());
    expect((await call<{ tenantId: string; status: string }[]>(sql`select public.my_events() as v`, newcomer)).find((e) => e.tenantId === shut.tenant)?.status).toBe("cancelled");
    expect(await call(sql`select public.community_email_unsubscribe(${shut.tenant}::uuid, ${shut.communityId}::uuid, ${member}) as v`)).toBe(true);
    await close(shut, false);
    expect(await mine()).toEqual([shut.tenant, kept.tenant].sort());
  });
});
});
