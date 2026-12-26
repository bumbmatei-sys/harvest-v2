import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
vi.mock("../../src/server/auth-instance", () => ({ getAuth: vi.fn() }));
import { errorResponse } from "../../src/server/http";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createCommunity, getCommunity, listCategories, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity, getPublicCommunity, listDiscover } from "../../src/server/community-joining";
import { deleteComment, deletePost, forumContext, getPost, listPosts, moderate, saveComment, savePost, toggleLike } from "../../src/server/community-forum";
import { decideHeld, reportContent } from "../../src/server/community-moderation";
import { listNotifications, unreadCount } from "../../src/server/community-notifications";
import { publicCreatorPage } from "../../src/server/creator-page";
import { deleteChatMessage, saveChatChannel } from "../../src/server/community-chat";
import { dmChangeMessage, dmStart } from "../../src/server/community-dm";
import { randomUUID } from "node:crypto";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { communityTakedownFor, harvestPaused, respondToCommunityHarvestReport, staffCommunityOpenCount, staffCommunityReports, staffCommunityTakedown,
  staffResolveCommunityReport, submitContentHarvestReport } from "../../src/server/community-takedown";
import { withTenant, withUser } from "../../src/server/tenancy";
import { requestHarvestReview, staffDeclineAppeal } from "../../src/server/community-takedown";
import { decideApplication } from "../../src/server/community-applications";
import { getBioPage, getPublicBio, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { createCampaign } from "../../src/server/campaigns";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { getLanding, resolvePublishedLanding, writeLanding } from "../../src/server/connect-landing";
import { readCommunityPoints, writeCommunityPoints } from "../../src/server/community-points";
import type { LandingDefinition } from "../../src/lib/connect-landing";
import { passSecondCheck } from "../staff-check";

// Harvest staff takedown for communities, posts and replies (0184): reports, rate limits, staff roles, the public 404, Discover, hidden posts,
// restore, audit and ministry isolation. The migrations run as a non-bypass owner, so every owner policy is exercised as in production.
let f: Awaited<ReturnType<typeof testDatabase>>;
let a: string, b: string, clubA: string, clubB: string, generalA: string, generalB: string;
const origin = "http://localhost:3000";
const people = ["t-owner", "t-host", "t-one", "t-two", "t-outsider", "t-bowner", "t-bone", "t-staff", "t-reviewer", "t-admin", "t-new", "t-applicant", "t-mod", "t-pin", "t-del", "t-dm", "t-dm2", "t-gone"];
// The answer a route gives for the error (errorResponse maps database refusals such as P0404 the way the API does).
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : errorResponse(e).status));
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const visitorReport = (slug: string, data: unknown, ip = "203.0.113.40", extra: Record<string, string> = {}) => respondToCommunityHarvestReport(new Request(`${origin}/api/communities/${slug}/harvest-report`,
  { method: "POST", headers: { origin, "content-type": "application/json", "x-forwarded-for": ip, ...extra }, body: JSON.stringify(data) }), { params: Promise.resolve({ slug }) });
const audit = async (action: string) => (await f.admin.query("select actor_id, target_type, target_id, tenant_id from platform_staff_audit where action = $1 order by created_at", [action])).rows;
const legacyDiscover = async () => (await listDiscover(f.db, {})).items.map((i) => i.slug);
const approvedDiscover = async () => (await listDiscover(f.db, {}, { requireApproval: true })).items.map((i) => i.slug);
const search = async () => ((await f.db.transaction((tx) => tx.execute<{ r: { items: { slug: string }[] } }>(sql`select public.discover_search('', null, null, null, null, null, 'newest', 0, 24) as r`))).rows[0].r.items).map((i) => i.slug);

async function community(owner: string, tenant: string, name: string, slug: string) {
  const id = (await createCommunity(f.db, owner, tenant, { name, slug })).id;
  const { version } = await getCommunity(f.db, owner, tenant, id);
  const updated = await updateCommunity(f.db, owner, tenant, id, { version, visibility: "listed", allowOpen: true });
  await publishCommunity(f.db, owner, tenant, id, { version: updated.version, published: true });
  // A Discover listing, approved by staff, as the projection and the review would leave it.
  await f.admin.query(`insert into discover_listings (resource_type, resource_id, tenant_id, slug, name, host_name, pricing, admission, search_text, content_hash)
    values ('community', $1, $2, $3, $4, 'Host', 'free', '{open}', $3, 'h1') on conflict (resource_type, resource_id) do update set content_hash = 'h1'`, [id, tenant, slug, name]);
  await f.admin.query(`insert into discover_controls (tenant_id, resource_type, resource_id, owner_opt_in, category, language, review_state, reviewed_by, reviewed_at, reviewed_hash, current_hash)
    values ($1, 'community', $2, true, 'prayer', 'en', 'approved', 't-staff', now(), 'h1', 'h1')
    on conflict (tenant_id, resource_type, resource_id) do update set review_state = 'approved', reviewed_by = 't-staff', reviewed_hash = 'h1', current_hash = 'h1'`, [tenant, id]);
  return id;
}

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "t".repeat(40));
  await f.db.insert(users).values(people.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  a = (await createWorkspace(f.db, "t-owner", "Grace Church", "church")).tenantId;
  await putMember(f.db, "t-owner", a, "t-admin@example.invalid", "admin");
  b = (await createWorkspace(f.db, "t-bowner", "Hope Mission", "church")).tenantId;
  clubA = await community("t-owner", a, "Grace prayer", "grace-prayer");
  clubB = await community("t-bowner", b, "Hope circle", "hope-circle");
  for (const user of ["t-host", "t-one", "t-two"]) await enterCommunity(f.db, user, "grace-prayer", { rulesVersion: 0, adult: true });
  await enterCommunity(f.db, "t-bone", "hope-circle", { rulesVersion: 0, adult: true });
  await f.admin.query("update community_memberships set role = 'moderator' where user_id = 't-host' and community_id = $1", [clubA]);
  generalA = (await listCategories(f.db, "t-owner", a, clubA))[0].id;
  generalB = (await listCategories(f.db, "t-bowner", b, clubB))[0].id;
  await f.admin.query("select public.platform_staff_grant('t-staff', 'admin', 'ops@harvest')");
  await f.admin.query("select public.platform_staff_grant('t-reviewer', 'helper', 'ops@harvest')");
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("reports to Harvest", () => {
  it("accepts a visitor's report of a public community, keeps no address and answers the same for anything not public", async () => {
    const ok = await visitorReport("grace-prayer", { reason: "scam", note: "  Asks for money  " });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ accepted: true });
    const [row] = (await f.admin.query("select * from community_harvest_reports where target_type = 'community'")).rows;
    expect(row).toMatchObject({ tenant_id: a, community_id: clubA, target_id: clubA, reason: "scam", note: "Asks for money", status: "open" });
    expect(Object.keys(row).sort()).toEqual(["community_id", "created_at", "id", "note", "reason", "resolved_at", "resolved_by", "status", "target_id", "target_type", "tenant_id"]);
    // Only a keyed hash is kept, in a minute counter: never the address itself.
    const scopes = (await f.admin.query("select scope from community_harvest_report_quotas")).rows.map((r) => r.scope as string);
    expect(scopes.join(" ")).not.toContain("203.0.113.40");
    // A draft and an unknown slug get exactly the same answer.
    const draft = (await createCommunity(f.db, "t-owner", a, { name: "Draft", slug: "grace-draft" })).id;
    const answers = await Promise.all(["grace-draft", "no-such-community", "Bad Slug!"].map(async (slug) => { const r = await visitorReport(slug, { reason: "spam" }, "203.0.113.41"); return [r.status, await r.text()]; }));
    expect(new Set(answers.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(answers[0][0]).toBe(404);
    expect(draft).toBeTruthy();
    // Validation, the honeypot and the origin.
    expect((await visitorReport("grace-prayer", { reason: "nope" })).status).toBe(400);
    expect((await visitorReport("grace-prayer", { reason: "spam", note: "x".repeat(501) })).status).toBe(400);
    expect((await visitorReport("grace-prayer", { reason: "spam", website: "bot" })).status).toBe(200);
    expect((await visitorReport("grace-prayer", { reason: "spam" }, "203.0.113.42", { origin: "https://evil.example" })).status).toBe(404);
    expect(Number((await f.admin.query("select count(*) from community_harvest_reports")).rows[0].count)).toBe(1);
  });

  it("rate-limits three reports a minute per visitor and community, then answers 429", async () => {
    // The quota counts in wall-clock minute buckets, so start early in a minute: a run that straddles :00 would split its 35 reports over two buckets.
    const seconds = new Date().getSeconds();
    if (seconds > 40) await new Promise((resolve) => setTimeout(resolve, (61 - seconds) * 1000));
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await visitorReport("hope-circle", { reason: "spam" }, "198.51.100.7")).status);
    expect(results).toEqual([200, 200, 200, 429]);
    expect((await visitorReport("hope-circle", { reason: "spam" }, "198.51.100.8")).status).toBe(200);
    // Thirty a minute per community, whoever sends them.
    const many = [];
    for (let i = 0; i < 30; i++) many.push((await visitorReport("hope-circle", { reason: "other" }, `198.51.100.${20 + i}`)).status);
    expect(many.filter((s) => s === 429).length).toBeGreaterThan(0);
    await f.admin.query("delete from community_harvest_reports where community_id = $1", [clubB]);
    await f.admin.query("delete from community_harvest_report_quotas");
  });

  it("lets members report posts and replies they can read, never their own, and closes the tables to the app", async () => {
    const post = await savePost(f.db, "t-one", "grace-prayer", { categoryId: generalA, title: "Buy now", body: body("Cheap pills") });
    const reply = await saveComment(f.db, "t-one", "grace-prayer", post.id!, { body: "Spam reply" });
    expect(await submitContentHarvestReport(f.db, "t-two", "grace-prayer", { targetType: "post", targetId: post.id, reason: "spam" })).toBe("ok");
    expect(await submitContentHarvestReport(f.db, "t-two", "grace-prayer", { targetType: "comment", targetId: reply.id, reason: "harassment", note: "Rude" })).toBe("ok");
    // Own content, a non-member, the wrong community and an unknown id get the same answer.
    expect(await submitContentHarvestReport(f.db, "t-one", "grace-prayer", { targetType: "post", targetId: post.id, reason: "spam" })).toBe("not_found");
    expect(await submitContentHarvestReport(f.db, "t-outsider", "grace-prayer", { targetType: "post", targetId: post.id, reason: "spam" })).toBe("not_found");
    expect(await submitContentHarvestReport(f.db, "t-bone", "hope-circle", { targetType: "post", targetId: post.id, reason: "spam" })).toBe("not_found");
    expect(await submitContentHarvestReport(f.db, "t-two", "grace-prayer", { targetType: "post", targetId: "00000000-0000-4000-8000-000000000000", reason: "spam" })).toBe("not_found");
    expect(await submitContentHarvestReport(f.db, "t-two", "grace-prayer", { targetType: "member", targetId: post.id, reason: "spam" })).toBe("invalid");
    for (const table of ["community_harvest_reports", "community_harvest_report_quotas"]) {
      await expect(withUser(f.db, "t-two", (tx) => tx.execute(sql.raw(`select * from ${table}`)))).rejects.toThrow();
    }
    await expect(withUser(f.db, "t-two", (tx) => tx.execute(sql`select public.community_harvest_report_record(${a}::uuid, ${clubA}::uuid, 'post', ${post.id}::uuid, 'spam', null, ${"a".repeat(64)})`))).rejects.toThrow();
  });
});

describe("Harvest staff", () => {
  it("lists and resolves reports for staff only, with the open-report badge count", async () => {
    expect(await status(staffCommunityReports(f.db, "t-owner", "open"))).toBe(404);
    expect(await status(staffCommunityOpenCount(f.db, "t-one"))).toBe(404);
    const { reports, openCount } = await staffCommunityReports(f.db, "t-reviewer", "open");
    expect(openCount).toBe(3);
    expect(reports.map((r) => r.targetType).sort()).toEqual(["comment", "community", "post"]);
    expect(reports.find((r) => r.targetType === "post")).toMatchObject({ ministry: "Grace Church", community: "Grace prayer", slug: "grace-prayer", excerpt: "Buy now · Cheap pills", hidden: false, removed: false });
    expect(reports.find((r) => r.targetType === "comment")).toMatchObject({ excerpt: "Spam reply", note: "Rude" });
    const community = reports.find((r) => r.targetType === "community")!;
    // A Helper looks at reports and closes none.
    expect(await status(staffResolveCommunityReport(f.db, "t-reviewer", community.id, { status: "reviewed" }))).toBe(404);
    expect(await staffResolveCommunityReport(f.db, "t-staff", community.id, { status: "reviewed" })).toEqual({ resolved: true });
    expect(await status(staffResolveCommunityReport(f.db, "t-staff", community.id, { status: "dismissed" }))).toBe(404);
    expect(await status(staffResolveCommunityReport(f.db, "t-owner", reports[0].id, { status: "dismissed" }))).toBe(404);
    expect(await staffCommunityOpenCount(f.db, "t-staff")).toBe(2);
    expect((await staffCommunityReports(f.db, "t-staff", "reviewed")).reports.map((r) => r.id)).toEqual([community.id]);
    expect(await audit("community.report.reviewed")).toEqual([{ actor_id: "t-staff", target_type: "community_harvest_report", target_id: community.id, tenant_id: a }]);
    expect((await audit("community.reports")).map((r) => r.actor_id)).toEqual(["t-reviewer", "t-staff"]);
  });

  it("lets only staff admins hide or restore, in the server and in the database", async () => {
    expect(await status(staffCommunityTakedown(f.db, "t-reviewer", { targetType: "community", targetId: clubA, hidden: true, reason: "x" }))).toBe(404);
    await expect(withUser(f.db, "t-reviewer", (tx) => tx.execute(sql`select public.platform_community_takedown('community', ${clubA}::uuid, true, 'x')`))).rejects.toMatchObject({ cause: { message: "not staff" } });
    expect(await status(staffCommunityTakedown(f.db, "t-owner", { targetType: "community", targetId: clubA, hidden: true, reason: "x" }))).toBe(404);
    expect(await status(staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: clubA, hidden: true }))).toBe(400);
    // Only what someone reported: the other ministry's community has no report.
    expect(await status(staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: clubB, hidden: true, reason: "x" }))).toBe(404);
    // The app cannot write the takedown table itself.
    await expect(withUser(f.db, "t-owner", (tx) => tx.execute(sql`insert into community_takedowns (target_type, target_id, tenant_id, community_id, hidden, changed_by) values ('community', ${clubA}::uuid, ${a}::uuid, ${clubA}::uuid, false, 't-owner')`))).rejects.toThrow();
  });
});

describe("hiding and restoring a community", () => {
  it("404s the public page and Discover, shows members a paused notice and the owner the reason, and restores everything", async () => {
    expect(await getPublicCommunity(f.db, "grace-prayer")).not.toBeNull();
    expect(await legacyDiscover()).toEqual(expect.arrayContaining(["grace-prayer", "hope-circle"]));
    expect(await approvedDiscover()).toEqual(expect.arrayContaining(["grace-prayer", "hope-circle"]));
    expect(await search()).toEqual(expect.arrayContaining(["grace-prayer", "hope-circle"]));
    expect(await staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: clubA, hidden: true, reason: "Fundraising scam" })).toEqual({ hidden: true });

    expect(await getPublicCommunity(f.db, "grace-prayer")).toBeNull();
    for (const list of [await legacyDiscover(), await approvedDiscover(), await search()]) { expect(list).not.toContain("grace-prayer"); expect(list).toContain("hope-circle"); }
    expect((await visitorReport("grace-prayer", { reason: "spam" }, "203.0.113.90")).status).toBe(404);
    // Members (hosts included) read nothing and see a pause notice; only owners and admins get the reason. Non-members learn nothing.
    expect(await forumContext(f.db, "t-one", "grace-prayer")).toBeNull();
    expect(await forumContext(f.db, "t-owner", "grace-prayer")).toBeNull();
    expect(await harvestPaused(f.db, "t-one", "grace-prayer")).toEqual({ slug: "grace-prayer", name: "Grace prayer", manager: false, reason: null });
    expect(await harvestPaused(f.db, "t-owner", "grace-prayer")).toEqual({ slug: "grace-prayer", name: "Grace prayer", manager: true, reason: "Fundraising scam" });
    expect(await harvestPaused(f.db, "t-outsider", "grace-prayer")).toBeNull();
    expect(await harvestPaused(f.db, "t-bone", "hope-circle")).toBeNull();
    expect(await communityTakedownFor(f.db, "t-owner", a, clubA)).toEqual({ hidden: true, reason: "Fundraising scam", appeal: null });
    // The other ministry is untouched and cannot see the first ministry's standing.
    expect(await forumContext(f.db, "t-bone", "hope-circle")).not.toBeNull();
    expect(await communityTakedownFor(f.db, "t-bowner", b, clubB)).toEqual({ hidden: false, reason: null, appeal: null });
    expect(await withUser(f.db, "t-bowner", (tx) => tx.execute(sql`select * from community_takedowns`)).then((r) => r.rows)).toEqual([]);
    expect((await staffCommunityReports(f.db, "t-staff", "reviewed")).reports[0]).toMatchObject({ targetId: clubA, hidden: true });

    expect(await staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: clubA, hidden: false })).toEqual({ hidden: false });
    expect(await getPublicCommunity(f.db, "grace-prayer")).not.toBeNull();
    expect(await search()).toContain("grace-prayer");
    expect(await approvedDiscover()).toContain("grace-prayer");
    expect(await forumContext(f.db, "t-one", "grace-prayer")).not.toBeNull();
    expect(await harvestPaused(f.db, "t-one", "grace-prayer")).toBeNull();
    expect(await communityTakedownFor(f.db, "t-owner", a, clubA)).toEqual({ hidden: false, reason: null, appeal: null });
    expect((await audit("community.takedown.hide")).map((r) => [r.actor_id, r.target_type, r.target_id, r.tenant_id])).toEqual([["t-staff", "community", clubA, a]]);
    expect((await audit("community.takedown.restore")).map((r) => [r.actor_id, r.target_id])).toEqual([["t-staff", clubA]]);
  });
});

describe("hiding and restoring a post or reply", () => {
  it("hides a post from members but not from its author and the community's staff, who see the marker; restore brings it back", async () => {
    const { reports } = await staffCommunityReports(f.db, "t-staff", "open");
    const post = reports.find((r) => r.targetType === "post")!, reply = reports.find((r) => r.targetType === "comment")!;
    const other = await savePost(f.db, "t-two", "grace-prayer", { categoryId: generalA, title: "Fine", body: body("Hello") });
    const bPost = await savePost(f.db, "t-bone", "hope-circle", { categoryId: generalB, title: "Hope post", body: body("Hi") });
    expect(await staffCommunityTakedown(f.db, "t-staff", { targetType: "post", targetId: post.targetId, hidden: true, reason: "Spam" })).toEqual({ hidden: true });
    expect(await staffCommunityTakedown(f.db, "t-staff", { targetType: "comment", targetId: reply.targetId, hidden: true, reason: "Abuse" })).toEqual({ hidden: true });

    const ids = async (user: string) => (await listPosts(f.db, user, "grace-prayer")).posts.map((p) => p.id);
    expect(await ids("t-two")).not.toContain(post.targetId);
    expect(await ids("t-two")).toContain(other.id);
    await expect(getPost(f.db, "t-two", "grace-prayer", post.targetId)).rejects.toMatchObject({ status: 404 });
    expect((await f.admin.query("select count(*)::int n from community_posts where id = $1", [post.targetId])).rows[0].n).toBe(1);
    // A member with a direct read sees nothing either (row security, not only the service).
    expect((await withUser(f.db, "t-two", (tx) => tx.execute(sql`select id from community_posts where id = ${post.targetId}::uuid`))).rows).toEqual([]);
    for (const user of ["t-one", "t-host", "t-owner"]) {
      const listed = (await listPosts(f.db, user, "grace-prayer")).posts.find((p) => p.id === post.targetId);
      expect(listed, user).toMatchObject({ harvestHidden: true });
      expect((await getPost(f.db, user, "grace-prayer", post.targetId)).post.harvestHidden, user).toBe(true);
    }
    // The hidden reply: invisible to another member on a visible post, shown with the marker to its author and hosts.
    await staffCommunityTakedown(f.db, "t-staff", { targetType: "post", targetId: post.targetId, hidden: false });
    expect((await getPost(f.db, "t-two", "grace-prayer", post.targetId)).comments.map((c) => c.id)).not.toContain(reply.targetId);
    expect((await getPost(f.db, "t-host", "grace-prayer", post.targetId)).comments.find((c) => c.id === reply.targetId)).toMatchObject({ harvestHidden: true });
    expect((await getPost(f.db, "t-one", "grace-prayer", post.targetId)).comments.find((c) => c.id === reply.targetId)).toMatchObject({ harvestHidden: true });
    // Restore: everyone sees the post and the reply again, without a marker.
    await staffCommunityTakedown(f.db, "t-staff", { targetType: "comment", targetId: reply.targetId, hidden: false });
    expect(await ids("t-two")).toContain(post.targetId);
    expect((await getPost(f.db, "t-two", "grace-prayer", post.targetId)).comments.find((c) => c.id === reply.targetId)).toMatchObject({ harvestHidden: false });
    // The other ministry's forum is never affected.
    expect((await listPosts(f.db, "t-bone", "hope-circle")).posts.map((p) => p.id)).toEqual([bPost.id]);
    expect((await audit("community.takedown.hide")).map((r) => r.target_type)).toEqual(["community", "post", "comment"]);
    expect((await audit("community.takedown.restore")).map((r) => r.target_type)).toEqual(["community", "post", "comment"]);
    // Host moderation still works on the restored post.
    await moderate(f.db, "t-owner", "grace-prayer", { action: "pin", targetId: post.targetId });
  });

  it("leaves settings the app pre-sets unable to open the takedown tables", async () => {
    const rows = await withUser(f.db, "t-two", async (tx) => {
      await tx.execute(sql`select set_config('app.community_takedown', 'on', true)`);
      return (await tx.execute(sql`select count(*)::int n from community_takedowns`)).rows[0];
    });
    expect(rows).toEqual({ n: 0 });
    // community_definer_reset (run on entry by every community definer) blanks the flag too.
    expect((await f.admin.query("select prosrc from pg_proc where proname = 'community_definer_reset'")).rows[0].prosrc).toContain("'app.community_takedown'");
  });
});

describe("founder answers (27 Nov): review requests, read-only while paused, no new joins", () => {
  const pause = (hidden: boolean) => staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: clubA, hidden, ...(hidden ? { reason: "Fundraising scam" } : {}) });
  const ask = (user: string, message = "We removed the fundraiser.", tenant = a, community = clubA) => requestHarvestReview(f.db, user, tenant, community, { message });

  it("lets owners and admins request one review at a time, shows it to staff, and closes it on decline or restore", async () => {
    expect(await status(ask("t-owner"))).toBe(404); // not paused: nothing to review
    await pause(true);
    for (const user of ["t-one", "t-host", "t-outsider", "t-bowner"]) expect(await status(ask(user)), user).toBe(404);
    expect(await status(ask("t-owner", "x".repeat(1001)))).toBe(400);
    expect(await status(ask("t-owner", "   "))).toBe(400);
    expect(await ask("t-owner")).toEqual({ requested: true });
    expect(await status(ask("t-admin"))).toBe(409); // one open request at a time
    expect(await communityTakedownFor(f.db, "t-owner", a, clubA)).toMatchObject({ hidden: true, appeal: { status: "open" } });
    const row = (await staffCommunityReports(f.db, "t-reviewer", "reviewed")).reports.find((r) => r.targetId === clubA)!;
    expect(row).toMatchObject({ hidden: true, appeal: { status: "open", message: "We removed the fundraiser." } });
    expect(await status(staffDeclineAppeal(f.db, "t-reviewer", row.appeal!.id))).toBe(404); // admins only
    expect(await staffDeclineAppeal(f.db, "t-staff", row.appeal!.id)).toEqual({ declined: true });
    expect(await communityTakedownFor(f.db, "t-owner", a, clubA)).toMatchObject({ appeal: { status: "declined" } });
    // Three a day per community.
    expect(await ask("t-admin", "Second try")).toEqual({ requested: true });
    await staffDeclineAppeal(f.db, "t-staff", (await staffCommunityReports(f.db, "t-staff", "reviewed")).reports.find((r) => r.targetId === clubA)!.appeal!.id);
    expect(await ask("t-owner", "Third try")).toEqual({ requested: true });
    // Restoring answers the open request.
    await pause(false);
    expect((await f.admin.query("select status from community_takedown_appeals where community_id = $1 order by created_at", [clubA])).rows.map((r) => r.status))
      .toEqual(["declined", "declined", "restored"]);
    await pause(true);
    expect(await status(ask("t-owner", "Fourth"))).toBe(429);
    await pause(false);
    // Audited: the ministry's log and the staff log. The message never goes into an audit row.
    expect((await f.admin.query("select actor_id from audit_logs where action = 'community.takedown.appeal' and tenant_id = $1 order by created_at", [a])).rows.map((r) => r.actor_id))
      .toEqual(["t-owner", "t-admin", "t-owner"]);
    expect((await audit("community.appeal.declined")).map((r) => r.actor_id)).toEqual(["t-staff", "t-staff"]);
    expect(JSON.stringify((await f.admin.query("select * from audit_logs where action = 'community.takedown.appeal'")).rows)).not.toContain("fundraiser");
    // The other ministry cannot read these requests.
    expect((await withUser(f.db, "t-bowner", (tx) => tx.execute(sql`select * from community_takedown_appeals`))).rows).toEqual([]);
  });

  it("keeps settings open to owners and admins but makes forum and chat read-only for everyone, in the database", async () => {
    const post = await savePost(f.db, "t-two", "grace-prayer", { categoryId: generalA, title: "Before the pause", body: body("Hi") });
    await pause(true);
    // Settings still work for the ministry.
    const { version } = await getCommunity(f.db, "t-owner", a, clubA);
    expect((await updateCommunity(f.db, "t-admin", a, clubA, { version, tagline: "Fixed" })).tagline).toBe("Fixed");
    // Forum: nobody posts, replies, likes or edits, through the member path or the ministry's staff path.
    for (const user of ["t-owner", "t-host", "t-two"]) expect(await status(savePost(f.db, user, "grace-prayer", { categoryId: generalA, title: "No", body: body("No") })), user).toBe(404);
    const staffWrite = (statement: ReturnType<typeof sql>) => withTenant(f.db, "t-owner", a, "communities:manage", (tx) => tx.execute(statement));
    await expect(staffWrite(sql`insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, body_text) values (${a}::uuid, ${clubA}::uuid, ${generalA}::uuid, 't-owner', 'x', '{}'::jsonb, 'x')`))
      .rejects.toMatchObject({ cause: { code: "P0404" } });
    await expect(staffWrite(sql`update community_posts set title = 'Edited' where id = ${post.id}::uuid`)).rejects.toMatchObject({ cause: { code: "P0404" } });
    await expect(f.admin.query("insert into community_comments (tenant_id, community_id, post_id, author_id, body) values ($1, $2, $3, 't-owner', 'x')", [a, clubA, post.id])).rejects.toMatchObject({ code: "P0404" });
    await expect(f.admin.query("insert into community_likes (tenant_id, community_id, target_type, target_id, user_id) values ($1, $2, 'post', $3, 't-owner')", [a, clubA, post.id])).rejects.toMatchObject({ code: "P0404" });
    // Chat and private messages: no chat role for anyone, owners included.
    const role = async (user: string) => (await f.admin.query("select public.community_chat_role($1, $2, $3) r", [a, clubA, user])).rows[0].r;
    expect([await role("t-owner"), await role("t-admin"), await role("t-host"), await role("t-two")]).toEqual([null, null, null, null]);
    // Deleting still works (retention and account erasure), and the neutral API answer is the missing-community 404.
    await f.admin.query("delete from community_posts where id = $1", [post.id]);
    await pause(false);
    expect(await role("t-owner")).toBe("owner");
    expect(await savePost(f.db, "t-two", "grace-prayer", { categoryId: generalA, title: "After", body: body("Back") })).toMatchObject({ outcome: "ok" });
  });

  it("refuses new joins and applications while paused, through any path, with the missing-community answer", async () => {
    const apply = (await createCommunity(f.db, "t-owner", a, { name: "Grace apply", slug: "grace-apply" })).id;
    const v = (await getCommunity(f.db, "t-owner", a, apply)).version;
    const u = await updateCommunity(f.db, "t-owner", a, apply, { version: v, visibility: "listed", allowApply: true });
    await publishCommunity(f.db, "t-owner", a, apply, { version: u.version, published: true });
    expect(await enterCommunity(f.db, "t-applicant", "grace-apply", { rulesVersion: 0, adult: true })).toMatchObject({});
    const [pending] = (await f.admin.query("select id from community_applications where community_id = $1", [apply])).rows;
    expect((await visitorReport("grace-apply", { reason: "other" }, "203.0.113.120")).status).toBe(200);
    await staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: apply, hidden: true, reason: "Review" });
    await pause(true);
    const missing = await status(enterCommunity(f.db, "t-new", "no-such-community", { rulesVersion: 0, adult: true }));
    expect(await status(enterCommunity(f.db, "t-new", "grace-prayer", { rulesVersion: 0, adult: true }))).toBe(missing);
    expect(await status(enterCommunity(f.db, "t-new", "grace-apply", { rulesVersion: 0, adult: true }))).toBe(missing);
    expect(missing).toBe(404);
    // Approving an earlier application and a direct insert are refused too.
    expect(await status(decideApplication(f.db, "t-owner", a, apply, pending.id, { action: "approve" }))).toBe(404);
    await expect(f.admin.query("insert into community_memberships (tenant_id, community_id, user_id, role, status, joined_at) values ($1, $2, 't-new', 'member', 'active', now())", [a, clubA]))
      .rejects.toMatchObject({ code: "P0404" });
    // Existing members can still leave.
    await f.admin.query("update community_memberships set status = 'left' where user_id = 't-two' and community_id = $1", [clubA]);
    await expect(f.admin.query("update community_memberships set status = 'active' where user_id = 't-two' and community_id = $1", [clubA])).rejects.toMatchObject({ code: "P0404" });
    await pause(false);
    await f.admin.query("update community_memberships set status = 'active' where user_id = 't-two' and community_id = $1", [clubA]);
    expect(await enterCommunity(f.db, "t-new", "grace-prayer", { rulesVersion: 0, adult: true })).toBeTruthy();
  });

  it("leaves a paused community out of link in bio, and brings it back on restore", async () => {
    const page = await getBioPage(f.db, "t-owner", a);
    const saved = await saveBioDraft(f.db, "t-owner", a, { version: page.version, handle: "grace-takedown",
      definition: { ...emptyBioDefinition("Grace Church"), blocks: [{ type: "community", id: "cccccccc", hidden: false, tab: "home", communityId: clubA }] } });
    // A ready profile photo is required to publish (founder decision 25 Nov), set through the owner's definer as the editor does.
    const file = randomUUID();
    await f.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
      [file, a, saved.id, `workspaces/${a}/bio/${saved.id}/files/${file}`, "c".repeat(64)]);
    expect(await withUser(f.db, "t-owner", async (tx) => (await tx.execute<{ r: { outcome: string } }>(sql`select public.bio_photo_operate(${a}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb) r`)).rows[0].r.outcome)).toBe("ok");
    await transitionBioPage(f.db, "t-owner", a, { action: "publish", version: (await getBioPage(f.db, "t-owner", a)).version });
    const view = async () => JSON.stringify(await getPublicBio(f.db, "grace-takedown"));
    expect(await view()).toContain("Grace prayer");
    await pause(true);
    expect(await view()).not.toContain("Grace prayer");
    await pause(false);
    expect(await view()).toContain("Grace prayer");
  });
});

describe("round 3: account deletion and own deletes while paused", () => {
  let chatClub: string, chatGeneral: string, channel: string;
  type R = { outcome: string; message?: { id: string }; conversation?: { id: string } };
  const chat = (user: string, fn: string, args: unknown[]) => withUser(f.db, user, async (tx) => (await tx.execute<{ result: R }>(
    sql`select ${sql.raw("public." + fn)}(${sql.join(["grace-chat", ...args].map((v) => sql`${sql.param(v)}`), sql`,`)}) result`)).rows[0].result);
  const say = async (user: string, text: string) => { const r = await chat(user, "community_message_send", [channel, null, text, [], randomUUID()]); expect(r.outcome, text).toBe("ok"); return r.message!.id; };
  const pauseChat = (hidden: boolean) => staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: chatClub, hidden, ...(hidden ? { reason: "Review" } : {}) });

  beforeAll(async () => {
    chatClub = await community("t-owner", a, "Grace chat", "grace-chat");
    for (const user of ["t-mod", "t-pin", "t-del", "t-dm", "t-dm2", "t-one", "t-gone"]) await enterCommunity(f.db, user, "grace-chat", { rulesVersion: 0, adult: true });
    await f.admin.query("update community_memberships set role = 'moderator' where community_id = $1 and user_id = any($2)", [chatClub, ["t-mod", "t-pin", "t-del"]]);
    await f.admin.query("update communities set chat_enabled = true, dm_policy = 'members' where id = $1", [chatClub]);
    await f.admin.query("update community_memberships set dm_accept_members = true where community_id = $1", [chatClub]);
    chatGeneral = (await listCategories(f.db, "t-owner", a, chatClub))[0].id;
    const saved = await saveChatChannel(f.db, "t-owner", "grace-chat", null, { name: "Talk" });
    channel = (saved.channel as { id: string }).id;
    expect((await visitorReport("grace-chat", { reason: "other" }, "203.0.113.150")).status).toBe(200);
  });

  it("lets accounts that removed, pinned or deleted content in a paused community be deleted", async () => {
    const removedPost = await savePost(f.db, "t-gone", "grace-chat", { categoryId: chatGeneral, title: "Removed", body: body("x") });
    await moderate(f.db, "t-mod", "grace-chat", { action: "remove_post", targetId: removedPost.id });
    const pinned = await say("t-gone", "Pin me"), removed = await say("t-gone", "Remove me");
    expect((await chat("t-pin", "community_message_moderate", [pinned, "pin"])).outcome).toBe("ok");
    expect((await chat("t-del", "community_message_moderate", [removed, "remove"])).outcome).toBe("ok");
    const started = await dmStart(f.db, "t-dm", "grace-chat", { targetUserId: "t-dm2", body: "Private", client_id: randomUUID() }) as R;
    expect(started.outcome).toBe("ok");
    expect((await dmChangeMessage(f.db, "t-dm", "grace-chat", started.message!.id, "delete")).outcome).toBe("ok");
    await pauseChat(true);
    const leaving = ["t-mod", "t-pin", "t-del"];
    // The product's account deletion (#319, 0136) works while the community is paused: it clears authorship, deletes private messages and anonymises.
    await expect(deleteMyAccount(f.db, "t-dm", new Date(), { confirm: "DELETE" }, null)).resolves.toMatchObject({ reference: expect.any(String) });
    await expect(deleteMyAccount(f.db, "t-gone", new Date(), { confirm: "DELETE" }, null)).resolves.toMatchObject({ reference: expect.any(String) });
    expect((await f.admin.query("select count(*)::int n from community_posts where id = $1 and author_id is null", [removedPost.id])).rows[0].n).toBe(1);
    // A hard delete of the user rows fires ON DELETE SET NULL on removed_by, pinned_by and deleted_by in the paused community's posts, chat and DMs.
    // Audit rows are append-only and keep the actor, so this test clears them first (the product never hard-deletes users today).
    await f.admin.query("alter table audit_logs disable trigger user");
    try { await f.admin.query("delete from audit_logs where actor_id = any($1)", [leaving]); } finally { await f.admin.query("alter table audit_logs enable trigger user"); }
    for (const user of leaving) await expect(f.admin.query("delete from users where id = $1", [user]), user).resolves.toBeTruthy();
    const refs = (await f.admin.query("select (select removed_by from community_posts where id = $1) a, (select pinned_by from community_messages where id = $2) b, (select deleted_by from community_messages where id = $3) c",
      [removedPost.id, pinned, removed])).rows[0];
    expect(refs).toEqual({ a: null, b: null, c: null });
    // Clearing is the only change allowed: a reference cannot be reassigned to someone else.
    await expect(f.admin.query("update community_messages set author_id = 't-two' where id = $1", [pinned])).rejects.toMatchObject({ code: "P0404" });
    await pauseChat(false);
  });

  it("lets members delete only their own posts, replies, chat messages and private messages while paused", async () => {
    const mine = await savePost(f.db, "t-one", "grace-chat", { categoryId: chatGeneral, title: "Mine", body: body("x") });
    const theirs = await savePost(f.db, "t-dm2", "grace-chat", { categoryId: chatGeneral, title: "Theirs", body: body("x") });
    const reply = await saveComment(f.db, "t-one", "grace-chat", theirs.id!, { body: "My reply" });
    const message = await say("t-one", "My message"), other = await say("t-dm2", "Their message");
    const dm = await dmStart(f.db, "t-one", "grace-chat", { targetUserId: "t-dm2", body: "Hi", client_id: randomUUID() }) as R;
    await pauseChat(true);
    // Editing and writing stay closed.
    expect(await status(savePost(f.db, "t-one", "grace-chat", { categoryId: chatGeneral, title: "Edited", body: body("y") }, mine.id!))).toBe(404);
    // Someone else's content: the same not-found answer.
    expect(await status(deletePost(f.db, "t-one", "grace-chat", theirs.id!))).toBe(404);
    expect(await status(deleteChatMessage(f.db, "t-one", "grace-chat", other))).toBe(404);
    expect(await status(deleteChatMessage(f.db, "t-one", "grace-chat", message, true))).toBe(404);
    // Their own: deleted.
    expect(await deletePost(f.db, "t-one", "grace-chat", mine.id!)).toMatchObject({ outcome: "ok" });
    expect(await deleteComment(f.db, "t-one", "grace-chat", reply.id!)).toMatchObject({ outcome: "ok" });
    expect(await deleteChatMessage(f.db, "t-one", "grace-chat", message)).toMatchObject({ outcome: "ok" });
    expect(await dmChangeMessage(f.db, "t-one", "grace-chat", dm.message!.id, "delete")).toMatchObject({ outcome: "ok" });
    expect(await dmChangeMessage(f.db, "t-dm2", "grace-chat", dm.message!.id, "delete")).toMatchObject({ outcome: "not_found" });
    const rows = (await f.admin.query(`select (select removed_by from community_posts where id = $1) post, (select removed_by from community_comments where id = $2) reply,
      (select deleted_kind from community_messages where id = $3) message, (select deleted_by from community_dm_messages where id = $4) dm, (select removed_at is null from community_posts where id = $5) theirs`,
      [mine.id, reply.id, message, dm.message!.id, theirs.id])).rows[0];
    expect(rows).toEqual({ post: "t-one", reply: "t-one", message: "author", dm: "t-one", theirs: true });
    // A non-paused community never uses this path.
    await pauseChat(false);
    expect(await withUser(f.db, "t-one", async (tx) => (await tx.execute<{ v: { outcome: string } }>(sql`select public.community_harvest_delete_own('grace-chat', 'post', ${theirs.id}::uuid) as v`)).rows[0].v.outcome)).toBe("not_found");
  });

  it("answers a concurrent second review request with 'already open', never an error", async () => {
    await pauseChat(true);
    const results = await Promise.all([1, 2].map((n) => status(requestHarvestReview(f.db, n === 1 ? "t-owner" : "t-admin", a, chatClub, { message: `Request ${n}` }))));
    expect(results.sort()).toEqual([200, 409]);
    await pauseChat(false);
  });
});

describe("reads added after this pull request was written (Discover recommendations, Connect landing, post details, points)", () => {
  let club: string, general: string;
  const slug = "grace-later";
  const pauseLater = (hidden: boolean) => staffCommunityTakedown(f.db, "t-staff", { targetType: "community", targetId: club, hidden, ...(hidden ? { reason: "Review" } : {}) });
  const hide = (targetType: "post" | "comment", targetId: string, hidden: boolean) => staffCommunityTakedown(f.db, "t-staff", { targetType, targetId, hidden, ...(hidden ? { reason: "Spam" } : {}) });
  const recommended = async () => ((await f.db.transaction((tx) => tx.execute<{ v: { slug: string }[] }>(sql`select public.discover_recommend(null, '{}'::uuid[], 12) as v`))).rows[0].v).map((i) => i.slug);
  const leaderboard = async () => Object.fromEntries((await readCommunityPoints(f.db, "t-owner", a, club, "all")).leaderboard.map((r) => [r.userId, r.points]));
  const detailIds = (user: string, ids: string[]) => withUser(f.db, user, async (tx) => (await tx.execute<{ post_id: string }>(
    sql`select post_id from public.community_forum_read_details(${slug}, ${"{" + ids.join(",") + "}"}::uuid[])`)).rows.map((r) => r.post_id).sort());

  beforeAll(async () => {
    club = await community("t-owner", a, "Grace later", slug);
    for (const user of ["t-host", "t-one", "t-two"]) await enterCommunity(f.db, user, slug, { rulesVersion: 0, adult: true });
    await f.admin.query("update community_memberships set role = 'moderator' where user_id = 't-host' and community_id = $1", [club]);
    general = (await listCategories(f.db, "t-owner", a, club))[0].id;
    expect((await visitorReport(slug, { reason: "other" }, "203.0.113.200")).status).toBe(200);
  });

  it("leaves a paused community off the ministry's creator page, and brings it back on restore", async () => {
    const listed = async () => (await publicCreatorPage(f.db, a, { type: "community" })).items.map((i) => i.slug);
    const before = await listed();
    expect(before).toContain(slug);
    await pauseLater(true);
    try {
      // Only the paused community leaves the page; the ministry's other listed communities stay.
      expect(await listed()).toEqual(before.filter((s) => s !== slug));
    } finally { await pauseLater(false); }
    expect(await listed()).toEqual(before);
  });

  it("leaves a paused community out of Discover recommendations and off a Connect landing page, and brings it back on restore", async () => {
    const campaign = (await createCampaign(f.db, "t-owner", a, { name: "Synthetic outreach", type: "conference" }, "takedown-outreach")).id;
    const l = await createConnectLink(f.db, "t-owner", a, campaign, {});
    await transitionConnectLink(f.db, "t-owner", a, campaign, l.id, { action: "publish" });
    const definition: LandingDefinition = { heading: "Welcome", message: "Free resources first.", cards: [{ kind: "resource", resourceId: "first-reading" }], communityId: club };
    const current = await getLanding(f.db, "t-owner", a, campaign, l.id);
    const saved = await writeLanding(f.db, "t-owner", a, campaign, l.id, { definition, expectedRevision: current.revision, expectedCode: l.publicCode });
    await writeLanding(f.db, "t-owner", a, campaign, l.id, { expectedRevision: saved.revision, expectedCode: l.publicCode }, true);
    const card = async () => (await resolvePublishedLanding(f.db, "qr", l.publicCode))?.community?.slug;

    expect(await recommended()).toContain(slug);
    expect(await card()).toBe(slug);
    await pauseLater(true);
    expect(await recommended()).not.toContain(slug);
    expect(await recommended()).toContain("hope-circle");
    expect(await card()).toBeUndefined();
    // The rest of the landing page still answers.
    expect((await resolvePublishedLanding(f.db, "qr", l.publicCode))?.definition?.heading).toBe("Welcome");
    await pauseLater(false);
    expect(await recommended()).toContain(slug);
    expect(await card()).toBe(slug);
  });

  it("returns a hidden post's details only to its author and the community's hosts", async () => {
    const post = await savePost(f.db, "t-one", slug, { categoryId: general, title: "Details", body: body("With a place"), postDetails: { location: "Synthetic hall" } });
    const other = await savePost(f.db, "t-two", slug, { categoryId: general, title: "Other", body: body("Fine") });
    const both = [post.id!, other.id!].sort();
    expect(await detailIds("t-two", both)).toEqual(both);
    expect(await submitContentHarvestReport(f.db, "t-two", slug, { targetType: "post", targetId: post.id, reason: "spam" })).toBe("ok");
    await hide("post", post.id!, true);
    expect(await detailIds("t-two", both)).toEqual([other.id]);
    for (const user of ["t-one", "t-host", "t-owner"]) expect(await detailIds(user, both), user).toEqual(both);
    await hide("post", post.id!, false);
    expect(await detailIds("t-two", both)).toEqual(both);
  });

  it("counts no points for hidden posts or replies (nor replies under a hidden post), and refuses points writes while paused", async () => {
    await writeCommunityPoints(f.db, "t-owner", a, club, { action: "settings", input: { enabled: true, post: 5, reply: 2, lesson: 10, event: 15, thresholds: [25] } });
    await f.admin.query("update community_posts set removed_at = now(), removed_by = author_id where community_id = $1", [club]);
    const post = await savePost(f.db, "t-one", slug, { categoryId: general, title: "Points", body: body("Earns") });
    const reply = await saveComment(f.db, "t-two", slug, post.id!, { body: "Reply earns" });
    const own = await saveComment(f.db, "t-host", slug, post.id!, { body: "Host reply" });
    expect(await leaderboard()).toEqual({ "t-one": 5, "t-two": 2, "t-host": 2 });
    expect(await submitContentHarvestReport(f.db, "t-two", slug, { targetType: "post", targetId: post.id, reason: "spam" })).toBe("ok");
    expect(await submitContentHarvestReport(f.db, "t-one", slug, { targetType: "comment", targetId: reply.id, reason: "spam" })).toBe("ok");
    // A hidden post earns nothing, and neither do the replies under it.
    await hide("post", post.id!, true);
    expect(await leaderboard()).toEqual({});
    // A hidden reply earns nothing; the other reply and the post count again once the post is restored.
    await hide("post", post.id!, false);
    await hide("comment", reply.id!, true);
    expect(await leaderboard()).toEqual({ "t-one": 5, "t-host": 2 });
    await hide("comment", reply.id!, false);
    expect(await leaderboard()).toEqual({ "t-one": 5, "t-two": 2, "t-host": 2 });
    expect(own.id).toBeTruthy();

    // Paused: settings, challenges and joins are refused with the missing-community answer; the owners' read still answers.
    const challenge = { action: "create", input: { title: "Post twice", startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), goal: "post", target: 2 } };
    const { id: challengeId } = await writeCommunityPoints(f.db, "t-owner", a, club, challenge);
    await pauseLater(true);
    expect(await status(writeCommunityPoints(f.db, "t-owner", a, club, { action: "settings", input: { enabled: true, post: 50, reply: 2, lesson: 10, event: 15, thresholds: [25] } }))).toBe(404);
    expect(await status(writeCommunityPoints(f.db, "t-owner", a, club, challenge))).toBe(404);
    expect(await status(writeCommunityPoints(f.db, "t-one", a, club, { action: "join", input: { challengeId } }))).toBe(404);
    expect(await status(writeCommunityPoints(f.db, "t-owner", a, club, { action: "hide", input: { userId: "t-one", hidden: true } }))).toBe(404);
    expect((await readCommunityPoints(f.db, "t-owner", a, club, "all")).settings.post).toBe(5);
    expect((await f.admin.query("select count(*)::int n from community_challenges where community_id = $1", [club])).rows[0].n).toBe(1);
    await pauseLater(false);
    expect(await writeCommunityPoints(f.db, "t-one", a, club, { action: "join", input: { challengeId } })).toMatchObject({ outcome: "ok" });
  });

  it("takes no likes, replies or host reports on a hidden post or reply (nor under a hidden post), and offers no hidden announcement", async () => {
    const post = await savePost(f.db, "t-one", slug, { categoryId: general, title: "Frozen", body: body("Hidden soon") });
    const reply = await saveComment(f.db, "t-host", slug, post.id!, { body: "Earlier reply" });
    await moderate(f.db, "t-owner", slug, { action: "pin", targetId: post.id });
    const announced = async () => (await listNotifications(f.db, "t-two", slug)).items.some((i) => i.kind === "announcement" && i.postId === post.id);
    expect(await announced()).toBe(true);
    expect(await submitContentHarvestReport(f.db, "t-host", slug, { targetType: "post", targetId: post.id, reason: "spam" })).toBe("ok");
    await hide("post", post.id!, true);
    const counts = async () => (await f.admin.query("select (select count(*)::int from community_likes where target_id = any($1)) likes, (select count(*)::int from community_comments where post_id = $2) replies, (select count(*)::int from community_reports where target_id = any($3)) reports",
      [[post.id, reply.id], post.id, [post.id, reply.id]])).rows[0];
    const before = await counts();
    // Members, the author and the hosts alike: the same answer as for a removed post.
    for (const user of ["t-two", "t-one", "t-host"]) {
      expect(await status(toggleLike(f.db, user, slug, { targetType: "post", targetId: post.id })), user).toBe(404);
      expect(await status(toggleLike(f.db, user, slug, { targetType: "comment", targetId: reply.id })), user).toBe(404);
      expect(await status(saveComment(f.db, user, slug, post.id!, { body: "Still here" })), user).toBe(404);
    }
    expect(await status(reportContent(f.db, "t-two", slug, { targetType: "post", targetId: post.id, reason: "spam" }))).toBe(404);
    expect(await status(reportContent(f.db, "t-two", slug, { targetType: "comment", targetId: reply.id, reason: "spam" }))).toBe(404);
    expect(await counts()).toEqual(before);
    expect(await announced()).toBe(false);
    // A hidden reply under a visible post: no likes or host reports on it; the post itself still takes them.
    await hide("post", post.id!, false);
    expect(await announced()).toBe(true);
    expect(await submitContentHarvestReport(f.db, "t-one", slug, { targetType: "comment", targetId: reply.id, reason: "spam" })).toBe("ok");
    await hide("comment", reply.id!, true);
    expect(await status(toggleLike(f.db, "t-two", slug, { targetType: "comment", targetId: reply.id }))).toBe(404);
    expect(await status(reportContent(f.db, "t-two", slug, { targetType: "comment", targetId: reply.id, reason: "spam" }))).toBe(404);
    expect(await toggleLike(f.db, "t-two", slug, { targetType: "post", targetId: post.id })).toEqual({ liked: true });
    expect(await status(saveComment(f.db, "t-two", slug, post.id!, { body: "New reply" }))).toBe(200);
    await hide("comment", reply.id!, false);
    expect(await toggleLike(f.db, "t-two", slug, { targetType: "comment", targetId: reply.id })).toEqual({ liked: true });
    // The badge counts the announcement only while the post is visible, like the list (hosts still read the hidden post itself).
    const badge = () => unreadCount(f.db, "t-host", slug);
    const shown = await badge();
    await hide("post", post.id!, true);
    expect(await badge()).toBe(shown - 1);
    await hide("post", post.id!, false);
    expect(await badge()).toBe(shown);
  });

  it("notifies nobody when a host approves a held reply under a hidden post", async () => {
    const post = await savePost(f.db, "t-one", slug, { categoryId: general, title: "Held under hidden", body: body("Soon hidden") });
    await f.admin.query("update communities set banned_words = ARRAY['casino'] where id = $1", [club]);
    const held = await saveComment(f.db, "t-two", slug, post.id!, { body: "casino tonight?" });
    await f.admin.query("update communities set banned_words = '{}' where id = $1", [club]);
    expect(await submitContentHarvestReport(f.db, "t-host", slug, { targetType: "post", targetId: post.id, reason: "spam" })).toBe("ok");
    await hide("post", post.id!, true);
    await decideHeld(f.db, "t-host", slug, { targetType: "comment", id: held.id, decision: "approve" });
    expect((await f.admin.query("select count(*)::int n from community_notifications where target_id = $1 and kind in ('reply', 'thread_reply')", [held.id])).rows[0].n).toBe(0);
    await hide("post", post.id!, false);
    // A reply Harvest hid under a visible post, edited by its author into a held one and then approved: no notices either.
    const own = await saveComment(f.db, "t-two", slug, post.id!, { body: "Fine at first" });
    expect(await submitContentHarvestReport(f.db, "t-host", slug, { targetType: "comment", targetId: own.id, reason: "spam" })).toBe("ok");
    await hide("comment", own.id!, true);
    await f.admin.query("update communities set banned_words = ARRAY['casino'] where id = $1", [club]);
    expect((await saveComment(f.db, "t-two", slug, post.id!, { body: "casino now" }, own.id!)).outcome).toBe("ok");
    expect((await f.admin.query("select held_reason from community_comments where id = $1", [own.id])).rows[0].held_reason).toBe("banned_word");
    await f.admin.query("update communities set banned_words = '{}' where id = $1", [club]);
    await f.admin.query("delete from community_notifications where target_id = $1 and kind in ('reply', 'thread_reply')", [own.id]);
    await decideHeld(f.db, "t-host", slug, { targetType: "comment", id: own.id, decision: "approve" });
    expect((await f.admin.query("select count(*)::int n from community_notifications where target_id = $1 and kind in ('reply', 'thread_reply')", [own.id])).rows[0].n).toBe(0);
    await hide("comment", own.id!, false);
  });
});
