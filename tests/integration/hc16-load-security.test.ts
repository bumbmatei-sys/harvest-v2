import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { Pool, type PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";
import { createCampaign } from "../../src/server/campaigns";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { getCampaignConnectMetrics, metricKeys } from "../../src/server/connect-metrics";
import { withUser } from "../../src/server/tenancy";
import * as schema from "../../src/db/schema";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { activeMembership, enterCommunity, getPublicCommunity, leaveCommunity } from "../../src/server/community-joining";
import { communityWelcome } from "../../src/server/community-welcome";
import { connectBeginnerCourse, connectCourseSetting } from "../../src/server/connect-beginner-course";
import { applyIntakeRights, publishIntakeForm, readIntakeManifest, submitIntake } from "../../src/server/connect-intake";
import { consumeInvitation, dispatchInvitation, prepareInvitation, readInvitationFlow } from "../../src/server/connect-invitations";
import { landingJoinCounts, resolvePublishedLanding, writeLanding } from "../../src/server/connect-landing";
import { receiptHash } from "../../src/server/connect-receipt";
import { runRetention } from "../../src/server/connect-retention";
import { assignFollowUpCase, getFollowUpCase, listFollowUpCases, openEligibleFollowUpCases, transitionFollowUpCase } from "../../src/server/follow-up-cases";
import { arrangeCommunityShelf, createCatalogItem, enrolInCatalogItem, getCatalogContent, setCatalogState, setCommunityProductLink } from "../../src/server/free-catalog";

// Fixed local workload only. No URL/environment target option, HTTP driver or provider client.
const WORKERS = 8, PER_WORKER = 25;
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let pool: Pool;
let network: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  const role = (await f.admin.query("select rolsuper,rolbypassrls from pg_roles where rolname=$1", [f.migrationOwner])).rows[0];
  expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  people = await seedPeople(f, "hc16", "example.invalid");
  // Stall guards bound failed assertions/lock probes; these are not product latency budgets.
  await f.pool.query("set statement_timeout = '15s'");
  pool = new Pool({ connectionString: f.appURL, max: WORKERS, statement_timeout: 15_000 });
  network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("NETWORK_FORBIDDEN"));
}, 90000);
afterAll(async () => {
  try { if (network) expect(network).not.toHaveBeenCalled(); } finally { network?.mockRestore(); await pool?.end(); await f?.close(); }
});

async function campaign(other = false) {
  const owner = other ? people.outsider : people.owner, tenant = other ? people.other : people.tenant;
  const id = (await createCampaign(f.db, owner, tenant, { name: "Synthetic HC-16", type: "conference" }, randomUUID())).id;
  const link = await createConnectLink(f.db, owner, tenant, id, {});
  await transitionConnectLink(f.db, owner, tenant, id, link.id, { action: "publish" });
  return { owner, tenant, id, link };
}
async function capture(client: PoolClient, code: string, enabled = true, tenantHint?: string) {
  await client.query("BEGIN");
  try {
    if (enabled) await client.query("select set_config('app.connect_intake_mode','synthetic',true)");
    if (tenantHint) await client.query("select set_config('app.tenant_id',$1,true)", [tenantHint]);
    const { rows: [row] } = await client.query<{ counted: boolean }>("select public.connect_record_scan('qr',$1) as counted", [code]);
    await client.query("COMMIT"); return row.counted;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}
async function scans(tenant: string, id: string) {
  return (await f.admin.query("select coalesce(sum(count),0)::int as n from campaign_scan_days where tenant_id=$1 and campaign_id=$2", [tenant, id])).rows[0].n as number;
}

it("eight physical application connections retain every concurrent increment in two ministries", async () => {
  const a = await campaign(), b = await campaign(true);
  const clients = await Promise.all(Array.from({ length: WORKERS }, () => pool.connect()));
  const times: number[] = [];
  try {
    const pids = await Promise.all(clients.map(async client => (await client.query("select pg_backend_pid() as pid")).rows[0].pid));
    expect(new Set(pids).size).toBe(WORKERS);
    const started = performance.now();
    const outcomes = await Promise.allSettled(clients.map(async (client, worker) => {
      for (let i = 0; i < PER_WORKER; i++) {
        const at = performance.now();
        expect(await capture(client, worker % 2 ? b.link.publicCode : a.link.publicCode)).toBe(true);
        times.push(performance.now() - at);
      }
    }));
    const failures = outcomes.filter(result => result.status === "rejected");
    expect(failures).toEqual([]);
    const elapsedMs = performance.now() - started;
    expect(times).toHaveLength(WORKERS * PER_WORKER);
    expect(await scans(a.tenant, a.id)).toBe(100); expect(await scans(b.tenant, b.id)).toBe(100);
    expect((await getCampaignConnectMetrics(f.db, a.owner, a.tenant, a.id)).metrics.scans).toBe(100);
    expect((await getCampaignConnectMetrics(f.db, b.owner, b.tenant, b.id)).metrics.scans).toBe(100);
    const sorted = times.sort((x, y) => x - y);
    // Counts and timings only; no URL, credential, code, tenant or contact identifiers.
    const observation = { workload: "hc16-local-scan-burst", connections: WORKERS, operations: times.length,
      elapsedMs: Math.round(elapsedMs), p50Ms: Math.round(sorted[Math.ceil(sorted.length * .5) - 1]),
      p95Ms: Math.round(sorted[Math.ceil(sorted.length * .95) - 1]), maxMs: Math.round(sorted.at(-1)!) };
    const evidence = await mkdtemp(join(tmpdir(), "hc16-local-evidence-"));
    await writeFile(join(evidence, "scan-burst.json"), JSON.stringify(observation, null, 2) + "\n");
    console.info(JSON.stringify(observation));
  } finally { clients.forEach(client => client.release()); }
}, 90000);

it("invalid and disabled capture bursts do not create counters, even after pooled synthetic transactions", async () => {
  const target = await campaign();
  const clients = await Promise.all(Array.from({ length: WORKERS }, () => pool.connect()));
  try {
    const outcomes = await Promise.allSettled(clients.map(async client => {
      for (let i = 0; i < 10; i++) {
        expect(await capture(client, "unknown-synthetic-code")).toBe(false);
        expect(await capture(client, target.link.publicCode, false)).toBe(false);
      }
    }));
    expect(outcomes.filter(result => result.status === "rejected")).toEqual([]);
    expect(await scans(target.tenant, target.id)).toBe(0);
    expect((await f.admin.query("select count(*)::int as n from campaign_scan_days where campaign_id=$1", [target.id])).rows[0].n).toBe(0);
  } finally { clients.forEach(client => client.release()); }
}, 90000);

it("code ownership overrides a forged tenant hint and pool reuse leaks no tenant/user/mode context", async () => {
  const a = await campaign(), b = await campaign(true), client = await pool.connect();
  try {
    for (let i = 0; i < 5; i++) expect(await capture(client, b.link.publicCode, true, a.tenant)).toBe(true);
    expect(await scans(a.tenant, a.id)).toBe(0); expect(await scans(b.tenant, b.id)).toBe(5);
    const { rows: [context] } = await client.query("select nullif(current_setting('app.tenant_id',true),'') as tenant, nullif(current_setting('app.user_id',true),'') as actor, nullif(current_setting('app.connect_intake_mode',true),'') as mode");
    expect(context).toEqual({ tenant: null, actor: null, mode: null });
    expect(await capture(client, b.link.publicCode, false)).toBe(false);
  } finally { client.release(); }
});

it("a metrics read sees committed counters while another connection holds an increment transaction", async () => {
  const target = await campaign();
  const writer = await pool.connect();
  try {
    for (let i = 0; i < 5; i++) await capture(writer, target.link.publicCode);
    await writer.query("BEGIN");
    try {
      await writer.query("select set_config('app.connect_intake_mode','synthetic',true)");
      for (let i = 0; i < 5; i++) await writer.query("select public.connect_record_scan('qr',$1)", [target.link.publicCode]);
      const before = await getCampaignConnectMetrics(f.db, target.owner, target.tenant, target.id);
      expect(before.metrics.scans).toBe(5);
      expect(Object.keys(before.metrics).sort()).toEqual([...metricKeys].sort());
      await writer.query("COMMIT");
    } catch (error) { await writer.query("ROLLBACK"); throw error; }
    expect((await getCampaignConnectMetrics(f.db, target.owner, target.tenant, target.id)).metrics.scans).toBe(10);
  } finally { writer.release(); }
}, 90000);

it("interleaved authorized and denied reads keep service and raw-SQL role/tenant boundaries", async () => {
  const target = await campaign();
  for (let i = 0; i < 12; i++) {
    await expect(getCampaignConnectMetrics(f.db, people.member, target.tenant, target.id)).rejects.toMatchObject({ status: 403 });
    await expect(getCampaignConnectMetrics(f.db, people.viewer, target.tenant, target.id)).rejects.toMatchObject({ status: 403 });
    await expect(getCampaignConnectMetrics(f.db, people.outsider, people.other, target.id)).rejects.toMatchObject({ status: 404 });
    await expect(withUser(f.db, people.member, async tx => {
      await tx.execute(sql`select set_config('app.tenant_id',${target.tenant},true)`);
      return tx.execute(sql`select public.connect_campaign_metrics(${target.tenant}::uuid,${target.id}::uuid)`);
    })).rejects.toBeTruthy();
    expect((await getCampaignConnectMetrics(f.db, target.owner, target.tenant, target.id)).metrics.scans).toBe(0);
  }
});

it("assembles a QR-to-community journey with a verified guest, optional course and scoped rights", async () => {
  vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic");
  vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "2".repeat(64));
  vi.stubEnv("DATABASE_URL", f.appURL);
  const { owner, tenant, member, outsider, other } = people;
  const guest = { id: "hc16-journey-guest", email: "hc16-guest@example.invalid", emailVerified: true };
  const privateName = "Synthetic private intake marker";
  const slug = "hc16-welcome-circle", courseSlug = "hc16-beginner";
  const db = drizzle(pool, { schema });
  const openCommunity = async (actor: string, ministry: string, address: string, apply = false) => {
    const { id } = await createCommunity(db, actor, ministry, { name: `Synthetic ${address}`, slug: address });
    const { version } = await getCommunity(db, actor, ministry, id);
    const updated = await updateCommunity(db, actor, ministry, id, { version, visibility: "listed", allowOpen: !apply, allowApply: apply,
      welcomeMessage: "Synthetic welcome", rulesList: ["Be kind"] });
    await publishCommunity(db, actor, ministry, id, { version: updated.version, published: true });
    return id;
  };
  try {
    await f.db.insert(schema.users).values({ ...guest, name: "Synthetic signed-in guest" });
    const community = await openCommunity(owner, tenant, slug);
    const foreign = await openCommunity(outsider, other, "hc16-other-circle", true);
    const course = await createCatalogItem(db, owner, tenant, { kind: "course", slug: courseSlug, title: "Synthetic beginner course",
      visibility: "unlisted", lessons: [{ title: "Synthetic first lesson", published: true, body: { type: "doc", content: [{ type: "paragraph" }] } }] });
    await setCatalogState(db, owner, tenant, course.id, { version: course.version, state: "published" });
    await setCommunityProductLink(db, owner, tenant, community, course.id, { position: 0 });
    await arrangeCommunityShelf(db, owner, tenant, community, { kind: "course", order: [course.id], featured: course.id });
    await expect(connectCourseSetting(db, owner, tenant, { beginnerCourseId: course.id })).resolves.toMatchObject({ guestLessons: false });

    const campaignId = (await createCampaign(db, owner, tenant, { name: "Synthetic assembled Connect", type: "conference" }, randomUUID())).id;
    const form = await publishIntakeForm(db, owner, tenant, campaignId, { name: "Synthetic QR form", notice: "Separate synthetic choices", retentionDays: 1,
      purposes: ["account_communications", "outreach_follow_up"], definition: { kind: "connect-intake-v3", syntheticOnly: true, preferredName: true, followUpChannel: "email" } });
    const link = await createConnectLink(db, owner, tenant, campaignId, { formVersionId: form.id });
    const { publicCode: code } = link;
    expect(await resolvePublishedLanding(db, "qr", code)).toBeUndefined();
    await transitionConnectLink(db, owner, tenant, campaignId, link.id, { action: "publish" });
    const landing = { heading: "Synthetic QR", message: "Free resources first.", cards: [{ kind: "resource", resourceId: "first-reading" }] };
    const save = (communityId: string) => writeLanding(db, owner, tenant, campaignId, link.id,
      { definition: { ...landing, communityId }, expectedRevision: 0, expectedCode: code });
    await expect(save(foreign)).rejects.toMatchObject({ status: 400 });
    const saved = await save(community);
    await writeLanding(db, owner, tenant, campaignId, link.id, { expectedRevision: saved.revision, expectedCode: code }, true);
    expect(await resolvePublishedLanding(db, "qr", code)).toMatchObject({ definition: landing, community: { slug } });
    expect(await communityWelcome(db, guest.id, slug)).toBeNull();

    const manifest = await readIntakeManifest(db, "qr", code);
    expect(manifest?.purposes.sort()).toEqual(["account_communications", "outreach_follow_up"]);
    if (!manifest) throw new Error("Synthetic intake manifest was unavailable");
    const { receiptToken, stamp, capability } = manifest;
    const submissionId = randomUUID();
    const submission = { receiptToken, stamp, capability, submissionId, purposes: manifest.purposes, preferredName: privateName, email: guest.email };
    const courseOffer = (token = receiptToken) => connectBeginnerCourse(db, "qr", code, { action: "offer", receiptToken: token });
    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    await expect(submitIntake(db, "qr", code, { ...submission, purposes: ["newsletter"] })).rejects.toMatchObject({ status: 400 });
    const wrongSource = await campaign(true);
    await expect(submitIntake(db, "qr", wrongSource.link.publicCode, submission)).rejects.toMatchObject({ status: 409 });
    const results = await Promise.all([submitIntake(db, "qr", code, submission), submitIntake(db, "qr", code, submission)]);
    expect(results.map((result) => "replayed" in result && result.replayed).sort()).toEqual([false, true]);
    expect((await f.admin.query("select id from campaign_responses where tenant_id=$1 and public_submission_id=$2", [tenant, submissionId])).rowCount).toBe(1);
    expect(await courseOffer()).toMatchObject({ slug: courseSlug, guestLessons: false });
    await expect(connectBeginnerCourse(db, "qr", code, { action: "start", receiptToken, slug: courseSlug })).rejects.toMatchObject({ status: 404 });
    vi.stubEnv("HARVEST_CONNECT_INTAKE", "off");
    expect(await readIntakeManifest(db, "qr", code)).toBeNull();
    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic");
    vi.stubEnv("VERCEL_ENV", "production");
    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await courseOffer()).toMatchObject({ slug: courseSlug, guestLessons: false });

    let invitationToken = "";
    expect(await dispatchInvitation(db, async mail => { expect(mail.to).toBe(guest.email); invitationToken = mail.token; })).toEqual({ status: "sent" });
    const expiredFlow = await prepareInvitation(db, { token: invitationToken });
    expect((await f.admin.query("update connect_invitation_flows set expires_at=now()-interval '1 second' where hash=$1", [receiptHash(expiredFlow)])).rowCount).toBe(1);
    expect(await readInvitationFlow(db, expiredFlow)).toBeNull();
    await expect(consumeInvitation(db, expiredFlow, guest, { action: "confirm" })).rejects.toMatchObject({ status: 409 });
    const flow = await prepareInvitation(db, { token: invitationToken });
    expect((await f.admin.query(`select has_function_privilege('harvest_app', 'public.connect_associate_verified(uuid,uuid,text,text,text)', 'EXECUTE') as allowed`)).rows).toEqual([{ allowed: false }]);
    // 0173 widens the stored address guard to the two reserved domains only, still anchored at both ends.
    const guard = "'^[^@[:space:]]+@example[.](test|invalid)$'";
    const { rows: [{ definition }] } = await f.admin.query("select pg_catalog.pg_get_functiondef('public.connect_associate_verified(uuid,uuid,text,text,text)'::regprocedure) as definition");
    expect(definition.split(`u.email !~* ${guard}`).length - 1).toBe(1);
    const addresses = ["a@example.test", "a@EXAMPLE.invalid", "a@example.invalid.attacker.com", "a@example.com", "a@sub.example.invalid", "a b@example.invalid", "@example.invalid"];
    const { rows: matched } = await f.admin.query(`select address, address ~* ${guard} as ok from unnest($1::text[]) as address`, [addresses]);
    expect(Object.fromEntries(matched.map((row: { address: string; ok: boolean }) => [row.address, row.ok]))).toEqual({
      "a@example.test": true, "a@EXAMPLE.invalid": true, "a@example.invalid.attacker.com": false, "a@example.com": false,
      "a@sub.example.invalid": false, "a b@example.invalid": false, "@example.invalid": false });
    await expect(consumeInvitation(db, flow, { ...guest, id: outsider }, { action: "confirm" })).rejects.toMatchObject({ status: 409 });
    expect((await consumeInvitation(db, flow, guest, { action: "confirm" })).next).toContain(encodeURIComponent(`/c/${code}`));
    // The verified claim alone closes the pending-receipt course path, before any follow-up or rights step.
    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    expect(await consumeInvitation(db, flow, guest, { action: "confirm" })).toEqual({ next: "/account/welcome" });
    const { rows: [response] } = await f.admin.query("select id, status, contact_id from campaign_responses where tenant_id=$1 and public_submission_id=$2", [tenant, submissionId]);
    expect(response).toMatchObject({ status: "associated", contact_id: expect.any(String) });
    expect((await f.admin.query("select user_id from connect_response_subjects where response_id=$1", [response.id])).rows).toEqual([{ user_id: guest.id }]);
    expect(await activeMembership(db, guest.id, slug)).toBeNull();

    const target = await getPublicCommunity(db, slug);
    if (!target) throw new Error("Synthetic community was unavailable");
    expect(await enterCommunity(db, guest.id, slug, { adult: true, rulesVersion: target.rulesVersion, questionsVersion: target.questionsVersion, qr: code })).toEqual({ outcome: "joined" });
    const welcome = await communityWelcome(db, guest.id, slug);
    expect(welcome).toMatchObject({ message: "Synthetic welcome", rules: ["Be kind"], starterCourse: { slug: courseSlug, enrolled: false } });
    expect(JSON.stringify(welcome)).not.toContain(privateName);
    expect(await communityWelcome(db, guest.id, "hc16-other-circle")).toBeNull();
    const requestTarget = await getPublicCommunity(db, "hc16-other-circle");
    if (!requestTarget) throw new Error("Synthetic request-access community was unavailable");
    expect(await enterCommunity(db, guest.id, "hc16-other-circle", { adult: true, rulesVersion: requestTarget.rulesVersion, questionsVersion: requestTarget.questionsVersion })).toEqual({ outcome: "applied" });
    expect(await communityWelcome(db, guest.id, "hc16-other-circle")).toBeNull();
    expect(await landingJoinCounts(db, owner, tenant, campaignId)).toEqual({ [link.id]: null });
    const metrics = await getCampaignConnectMetrics(db, owner, tenant, campaignId);
    expect(Object.keys(metrics.metrics).sort()).toEqual([...metricKeys].sort());
    expect(JSON.stringify(metrics)).not.toContain(guest.email);
    await expect(getCampaignConnectMetrics(db, outsider, tenant, campaignId)).rejects.toMatchObject({ status: 403 });

    expect(await openEligibleFollowUpCases(db, owner, tenant)).toEqual({ opened: 1 });
    expect(await openEligibleFollowUpCases(db, owner, tenant)).toEqual({ opened: 0 });
    const { items: [followUp] } = await listFollowUpCases(db, owner, tenant, { campaignId });
    const waiting = await transitionFollowUpCase(db, owner, tenant, followUp.id, { to: "awaiting_assignment", version: followUp.version });
    await expect(assignFollowUpCase(db, owner, tenant, followUp.id, { assigneeId: outsider, version: waiting.version })).rejects.toMatchObject({ status: 400 });
    await assignFollowUpCase(db, owner, tenant, followUp.id, { assigneeId: member, version: waiting.version });
    expect(await getFollowUpCase(db, member, tenant, followUp.id)).toMatchObject({ state: "assigned" });
    await applyIntakeRights(db, { receiptToken, action: "withdraw", purpose: "outreach_follow_up" });
    expect(await getFollowUpCase(db, owner, tenant, followUp.id)).toMatchObject({ state: "withdrawn", assigneeId: null });
    await expect(getFollowUpCase(db, member, tenant, followUp.id)).rejects.toMatchObject({ status: 403 });

    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    expect(await enrolInCatalogItem(db, guest.id, courseSlug)).toEqual({ enrolled: true });
    expect(await getCatalogContent(db, guest.id, courseSlug)).toMatchObject({ lessons: [{ title: "Synthetic first lesson" }] });
    await leaveCommunity(db, guest.id, slug, {});
    expect(await communityWelcome(db, guest.id, slug)).toBeNull();
    await applyIntakeRights(db, { receiptToken, action: "erase" });
    await expect(courseOffer()).rejects.toMatchObject({ status: 404 });
    expect((await f.admin.query("select user_id from connect_response_subjects where response_id=$1", [response.id])).rowCount).toBe(0);
    expect(await getCatalogContent(db, guest.id, courseSlug)).toMatchObject({ title: "Synthetic beginner course" });

    const pending = await readIntakeManifest(db, "qr", code);
    if (!pending) throw new Error("Synthetic replacement receipt was unavailable");
    const pendingId = randomUUID();
    await submitIntake(db, "qr", code, { ...submission, receiptToken: pending.receiptToken, stamp: pending.stamp, capability: pending.capability,
      purposes: ["outreach_follow_up"], submissionId: pendingId });
    await f.admin.query("begin");
    try {
      await f.admin.query(`set local role ${f.migrationOwner}`);
      await f.admin.query("select set_config('app.tenant_id', $1, true)", [tenant]);
      expect((await f.admin.query("update campaign_responses set expires_at=now()-interval '1 second' where tenant_id=$1 and public_submission_id=$2", [tenant, pendingId])).rowCount).toBe(1);
      await f.admin.query("commit");
    } catch (error) { await f.admin.query("rollback"); throw error; }
    expect(await runRetention(f.workerPool)).toMatchObject({ erased: 1, failed: 0 });
    await expect(courseOffer(pending.receiptToken)).rejects.toMatchObject({ status: 404 });
  } finally { vi.unstubAllEnvs(); }
}, 90_000);
