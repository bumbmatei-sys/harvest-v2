import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/db/client")>(),
  getDb: () => f.db,
}));
vi.mock("../../src/server/auth-instance", () => ({
  getAuth: () => ({ api: { getSession: async ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-actor");
    return id ? { user: { id }, session: { createdAt: new Date() } } : null;
  } } }),
}));

import { POST as inviteRoute } from "../../src/app/api/workspaces/[tenantId]/church-referrals/route";
import { GET as readRoute } from "../../src/app/api/workspaces/[tenantId]/church-referrals/[referralId]/route";
import { POST as consentRoute } from "../../src/app/api/church-referrals/route";
import { createContact, eraseContact } from "../../src/server/contacts";
import * as schema from "../../src/db/schema";
import { decideReferral, inviteToReferral, listReferrals, quoteReferral, readReferral, referralDestinations, referralLiaisons,
  referralNotice, referralNotices, referralSubjectRights, reviewChurchReferrals, sendReferral } from "../../src/server/church-referrals";
import { syntheticReferralsEnabled } from "../../src/server/church-referral-mode";
import { churchReferralRetention } from "../../src/server/church-referral-retention";
import { acceptChurchLink, requestChurchLink, unlinkChurch } from "../../src/server/church-network";
import { setChurchDirectoryOptIn } from "../../src/server/church-directory";
import { openReferral } from "../../src/server/connect-intake-crypto";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { saveMinistryProfile } from "../../src/server/ministry-profile";
import { staffVerifyChurch } from "../../src/server/platform/church-directory";
import { withUser } from "../../src/server/tenancy";
import { exportMyData } from "../../src/server/your-data";
import { testDatabase } from "../database";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";
import { callAs } from "../helpers/definer-call";
import { passSecondCheck } from "../staff-check";

const sender = "referral-sender", receiver = "referral-receiver", admin = "referral-recipient-admin";
const liaison = "referral-liaison", colleague = "referral-colleague", member = "referral-member";
const collaborator = "referral-connect-manage", viewOnly = "referral-connect-view", viewer = "referral-viewer";
const subject = "referral-subject", unverified = "referral-unverified", eraseSubject = "referral-erase-subject";
const receivingCollaborator = "referral-receiving-connect-manage";
const stranger = "referral-stranger", staff = "referral-platform-admin", reviewer = "referral-platform-reviewer";
const sendingName = "Hope Test Chapel", receivingName = "Grace Test Chapel";
const payload = { firstName: "Synthetic First", contact: { kind: "email", value: "referral.contact@example.invalid" }, note: "Synthetic private note" };
const exampleDate = () => new Date().toISOString().slice(0, 10);
const inaccessible = { status: 404 };
const preMigrationSender = "referral-upgrade-sender", preMigrationReceiver = "referral-upgrade-receiver";
const upgradeSending = randomUUID(), upgradeReceiving = randomUUID(), upgradeLink = randomUUID();
let f: Awaited<ReturnType<typeof testDatabase>>;
let sending: string, receiving: string, other: string, link: string;
const outbound = vi.fn(() => { throw new Error("Unexpected outbound fetch"); });
const publicProfile = (name: string) => ({ version: 0, published: true, fields: { name: { value: name, visibility: "public" } }, locations: [] });
const missingId = randomUUID();

beforeAll(async () => {
  f = await testDatabase({
    migrationOwner: true,
    // At 0192 both directory verification and direct links already exist. The remaining migrations, including HC-18,
    // run as the restricted owner with these rows present and then are applied again by the fixture.
    beforeTaskProjectsMigration: async db => {
      await db.query("insert into users(id, name, email) values ($1,$1,$1 || '@example.invalid'), ($2,$2,$2 || '@example.invalid')",
        [preMigrationSender, preMigrationReceiver]);
      await db.query("insert into workspaces(tenant_id, name, created_by) values ($1,'Upgrade sender',$2), ($3,'Upgrade receiver',$4)",
        [upgradeSending, preMigrationSender, upgradeReceiving, preMigrationReceiver]);
      await db.query("insert into workspace_members(tenant_id, user_id, role_id) values ($1,$2,'owner'), ($3,$4,'owner')",
        [upgradeSending, preMigrationSender, upgradeReceiving, preMigrationReceiver]);
      await db.query("insert into church_directory_entries(tenant_id, opted_in, verified_at) values ($1,true,now())", [upgradeReceiving]);
      await db.query("insert into church_network_links(id, parent_id, child_id, requested_by, accepted_by, accepted_at) values ($1,$2,$3,$4,$5,now())",
        [upgradeLink, upgradeSending, upgradeReceiving, preMigrationSender, preMigrationReceiver]);
    },
  });
  await passSecondCheck(f.admin);
  vi.stubEnv("DATABASE_URL", f.appURL);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.invalid");
  vi.stubEnv("HARVEST_CHURCH_REFERRALS", "synthetic");
  vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "39".repeat(32));
  vi.stubEnv("CRM_CONTACT_KEK_V1", "25".repeat(32));
  vi.stubEnv("CRM_LOOKUP_KEY_V1", "52".repeat(32));
  vi.stubGlobal("fetch", outbound);
  await f.db.insert(schema.users).values([sender, receiver, admin, liaison, colleague, member, collaborator,
    viewOnly, viewer, subject, unverified, eraseSubject, stranger, staff, reviewer, receivingCollaborator].map(id => ({
    id, name: id, email: `${id}@example.invalid`, emailVerified: id !== unverified,
  })));
  await f.admin.query("select public.platform_staff_grant($1, 'admin', 'synthetic-ops')", [staff]);
  await f.admin.query("select public.platform_staff_grant($1, 'helper', 'synthetic-ops')", [reviewer]);
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await f?.close();
});

beforeEach(async () => {
  await f.admin.query("delete from church_referral_limits");
  // Each test re-seeds these ministries for the same people, so they are written as grandfathered rows (17 Dec 2026 rule not re-applied).
  sending = (await createLegacyWorkspace(f.db, sender, sendingName, "church")).tenantId;
  receiving = (await createLegacyWorkspace(f.db, receiver, receivingName, "church")).tenantId;
  other = (await createLegacyWorkspace(f.db, stranger, "Other Test Chapel", "church")).tenantId;
  await saveMinistryProfile(f.db, sender, sending, publicProfile(sendingName));
  await saveMinistryProfile(f.db, receiver, receiving, publicProfile(receivingName));
  await saveMinistryProfile(f.db, stranger, other, publicProfile("Other Test Chapel"));
  await f.admin.query(`insert into workspace_members(tenant_id, user_id, role_id) values
    ($1,$3,'admin'), ($1,$4,'member'), ($1,$5,'member'), ($2,$6,'member'), ($2,$7,'collaborator'),
    ($2,$8,'collaborator'), ($2,$9,'viewer'), ($10,$4,'member'), ($2,$3,'admin')`,
  [receiving, sending, admin, liaison, colleague, member, collaborator, viewOnly, viewer, other]);
  await f.admin.query(`insert into workspace_member_access(tenant_id, user_id, area, level, granted_by) values
    ($1,$2,'connect','manage',$4), ($1,$3,'connect','view',$4)`, [sending, collaborator, viewOnly, sender]);
  await setChurchDirectoryOptIn(f.db, receiver, receiving, { optedIn: true });
  const requested = await requestChurchLink(f.db, sender, sending, { childId: receiving });
  link = requested.id;
  await acceptChurchLink(f.db, receiver, receiving, link, { accept: true });
  await staffVerifyChurch(f.db, staff, receiving, { verified: true });
  await referralLiaisons(f.db, receiver, receiving, { userIds: [liaison] });
});

function consent(invited: Awaited<ReturnType<typeof inviteToReferral>>, method: "verbal" | "device") {
  return {
    sendingName: invited.sendingName, receivingName: invited.receivingName, receivingTenant: invited.receivingTenant,
    version: referralNotice.version, locale: referralNotice.locale, agreed: true, age16OrOlder: true,
    fields: ["firstName", "email", "note"], method, ...(method === "verbal" && { date: exampleDate(), inPerson: true }),
  };
}

async function prepare(method: "verbal" | "device" = "verbal", from = sender) {
  const invited = await inviteToReferral(f.db, from, sending, { receivingTenant: receiving });
  return { invite: invited.invite, payload, consent: consent(invited, method) };
}

async function submit(method: "verbal" | "device" = "verbal", user = method === "verbal" ? sender : subject) {
  return sendReferral(f.db, user, await prepare(method));
}

async function expire(ids: string[]) {
  await f.admin.query(`update church_referrals set expires_at = now() - interval '1 second',
    sent_at = now() - interval '1 second' - interval '2160 hours' where id = any($1)`, [ids]);
}

it("starts off, chains from a populated restrictive-owner upgrade and leaves pre-existing links and listings intact", async () => {
  expect(syntheticReferralsEnabled({ DATABASE_URL: f.appURL, HARVEST_CONNECT_TEST_KEY: "39".repeat(32) })).toBe(false);
  expect(syntheticReferralsEnabled({ ...process.env, VERCEL_ENV: "production" })).toBe(false);
  expect(syntheticReferralsEnabled({ ...process.env, DATABASE_URL: "postgres://db.example.invalid/harvest_test" })).toBe(false);
  const old = await f.admin.query("select verified_at from church_directory_entries where tenant_id = $1", [upgradeReceiving]);
  expect(old.rows[0].verified_at).toBeInstanceOf(Date);
  expect((await f.admin.query("select accepted_at from church_network_links where id = $1", [upgradeLink])).rows[0].accepted_at).toBeInstanceOf(Date);
  expect((await f.admin.query("select rolbypassrls from pg_roles where rolname = $1", [f.migrationOwner])).rows).toEqual([{ rolbypassrls: false }]);
  vi.stubEnv("HARVEST_CHURCH_REFERRALS", "");
  try { expect(() => referralDestinations(f.db, sender, sending)).toThrowError(expect.objectContaining(inaccessible)); }
  finally { vi.stubEnv("HARVEST_CHURCH_REFERRALS", "synthetic"); }
});

it("requires a verified listing, active direct link and at least one current liaison; only owners and admins assign", async () => {
  await expect(referralLiaisons(f.db, liaison, receiving, { userIds: [colleague] })).rejects.toMatchObject(inaccessible);
  await expect(referralLiaisons(f.db, admin, receiving, { userIds: [stranger] })).rejects.toMatchObject({ status: 400 });
  await expect(referralLiaisons(f.db, admin, receiving, { userIds: [liaison, colleague] })).resolves.toMatchObject({
    liaisons: [{ userId: colleague }, { userId: liaison }],
  });
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([{ tenantId: receiving, name: receivingName }]);
  await referralLiaisons(f.db, admin, receiving, { userIds: [] });
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await expect(inviteToReferral(f.db, sender, sending, { receivingTenant: receiving })).rejects.toMatchObject(inaccessible);
  await referralLiaisons(f.db, admin, receiving, { userIds: [liaison] });
  await staffVerifyChurch(f.db, staff, receiving, { verified: false });
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await staffVerifyChurch(f.db, staff, receiving, { verified: true });
  await unlinkChurch(f.db, sender, sending, link);
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await expect(inviteToReferral(f.db, sender, sending, { receivingTenant: other })).rejects.toMatchObject(inaccessible);
});

it("does not invite a church whose listing has expired; a current one still works", async () => {
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '14 months' where tenant_id = $1", [receiving]);
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await expect(inviteToReferral(f.db, sender, sending, { receivingTenant: receiving })).rejects.toMatchObject(inaccessible);
  await f.admin.query("update church_directory_entries set verified_at = now() - interval '11 months' where tenant_id = $1", [receiving]);
  await expect(inviteToReferral(f.db, sender, sending, { receivingTenant: receiving })).resolves.toMatchObject({ receivingTenant: receiving });
});

it("binds checked consent to a verified device, exact destination and fields; supports staff verbal consent and reserved test phones", async () => {
  const device = await prepare("device");
  await expect(quoteReferral(f.db, unverified, device.invite)).rejects.toMatchObject(inaccessible);
  await expect(quoteReferral(f.db, subject, { ...device.invite, token: "1".repeat(64) })).rejects.toMatchObject(inaccessible);
  expect(await quoteReferral(f.db, subject, device.invite)).toMatchObject({ sendingName, receivingName, notice: { version: referralNotice.version } });
  await expect(sendReferral(f.db, unverified, device)).rejects.toMatchObject(inaccessible);
  for (const change of [
    { payload: { ...payload, firstName: " " } },
    { payload: { ...payload, contact: undefined } },
    { payload: { ...payload, phone: "+12025550123" } },
    { payload: { ...payload, note: "x".repeat(1001) } },
    { consent: { ...device.consent, agreed: false } },
    { consent: { ...device.consent, age16OrOlder: false } },
    { consent: { ...device.consent, fields: ["firstName", "phone"] } },
    { consent: { ...device.consent, version: "older" } },
  ]) expect(() => sendReferral(f.db, subject, { ...device, ...change })).toThrow();
  await expect(sendReferral(f.db, subject, { ...device, consent: { ...device.consent, receivingName: "Substituted" } })).rejects.toMatchObject({ status: 409 });
  await expect(sendReferral(f.db, subject, { ...device, consent: { ...device.consent, receivingTenant: other } })).rejects.toMatchObject(inaccessible);
  const sent = await sendReferral(f.db, subject, device);
  expect(sent.referral).toMatchObject({ state: "sent", responsibleTenant: sending });
  expect(sent).not.toHaveProperty("subjectAccess");
  expect(await sendReferral(f.db, subject, device)).toEqual(sent);
  await expect(sendReferral(f.db, subject, { ...device, payload: { ...payload, firstName: "Changed" } })).rejects.toMatchObject({ status: 409 });
  await expect(sendReferral(f.db, stranger, device)).rejects.toMatchObject(inaccessible);
  const verbal = await prepare();
  expect(() => sendReferral(f.db, sender, { ...verbal, consent: { ...verbal.consent, inPerson: false } })).toThrow();
  await expect(sendReferral(f.db, stranger, verbal)).rejects.toMatchObject(inaccessible);
  const phone = await sendReferral(f.db, sender, {
    ...verbal,
    payload: { firstName: payload.firstName, contact: { kind: "phone", value: "+1 (202) 555-0123" } },
    consent: { ...verbal.consent, fields: ["firstName", "phone"] },
  });
  expect(await readReferral(f.db, liaison, receiving, phone.referral.id)).toMatchObject({
    payload: { firstName: payload.firstName, contact: { kind: "phone", value: "+12025550123" } },
  });
  expect(await referralSubjectRights(f.db, null, phone.subjectAccess, false)).toMatchObject({
    consent: { method: "verbal", date: exampleDate(), version: referralNotice.version },
  });
  const record = (await f.admin.query("select sender_user_id from church_referrals where id = $1", [phone.referral.id])).rows[0];
  expect(record.sender_user_id).toBe(sender);
});

it("serves the consent flow through private routes, checks the origin and uses no outbound transport", async () => {
  const request = (method: string, user: string | null, body?: unknown, origin = "https://app.example.invalid") =>
    new Request("https://app.example.invalid/api/church-referrals", {
      method,
      headers: { origin, ...(user && { "x-test-actor": user }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const workspace = { params: Promise.resolve({ tenantId: sending }) };
  const draft = { receivingTenant: receiving };
  expect((await inviteRoute(request("POST", sender, draft, "https://wrong.example.invalid"), workspace)).status).toBe(403);
  expect((await inviteRoute(request("POST", null, draft), workspace)).status).toBe(401);
  const invitation = await inviteRoute(request("POST", sender, draft), workspace);
  expect(invitation.status).toBe(200);
  expect(invitation.headers.get("cache-control")).toBe("private, no-store");
  const invited = await invitation.json();
  const result = await consentRoute(request("POST", subject, {
    action: "submit",
    input: { invite: invited.invite, payload, consent: consent(invited, "device") },
  }));
  expect(result.status).toBe(200);
  const { referral } = await result.json();
  const path = { params: Promise.resolve({ tenantId: receiving, referralId: referral.id }) };
  const denial = await readRoute(request("GET", receiver), path);
  expect(denial.status).toBe(404);
  expect(denial.headers.get("cache-control")).toBe("private, no-store");
  const read = await readRoute(request("GET", liaison), path);
  expect(await read.json()).toMatchObject({ payload });
  expect(read.headers.get("cache-control")).toBe("private, no-store");
  expect(outbound).not.toHaveBeenCalled();
});

it("enforces sending roles and current liaison access; inbox and outbox metadata omit the payload", async () => {
  for (const user of [viewOnly, viewer, stranger]) await expect(prepare("verbal", user)).rejects.toMatchObject(inaccessible);
  await expect(prepare("verbal", admin)).resolves.toHaveProperty("invite");
  await expect(prepare("verbal", member)).resolves.toHaveProperty("invite");
  await expect(prepare("verbal", collaborator)).resolves.toHaveProperty("invite");
  await referralLiaisons(f.db, stranger, other, { userIds: [liaison] });
  const { referral } = await submit();
  for (const [user, tenant] of [[sender, sending], [receiver, receiving], [admin, receiving], [staff, receiving], [liaison, other]]) {
    await expect(readReferral(f.db, user, tenant, referral.id)).rejects.toMatchObject(inaccessible);
  }
  await expect(readReferral(f.db, liaison, receiving, missingId)).rejects.toMatchObject(inaccessible);
  expect((await listReferrals(f.db, sender, sending, "outbox")).items).toEqual([{ ...referral, counterpartName: receivingName }]);
  expect((await listReferrals(f.db, liaison, receiving, "inbox")).items).toEqual([{ ...referral, counterpartName: sendingName }]);
  const stored = (await f.admin.query("select envelope from church_referral_secrets where referral_id = $1", [referral.id])).rows[0].envelope;
  expect(JSON.stringify(stored)).not.toContain(payload.contact.value);
  expect(() => openReferral(stored, `referral:${other}:${referral.id}`)).toThrow();
  expect(() => openReferral(stored, `referral:${receiving}:${missingId}`)).toThrow();
  expect(await readReferral(f.db, liaison, receiving, referral.id)).toMatchObject({ sendingName, counterpartName: sendingName, payload });
  await referralLiaisons(f.db, admin, receiving, { userIds: [colleague] });
  await expect(readReferral(f.db, liaison, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  expect(await referralNotices(f.db, liaison, receiving)).toEqual([]);
  expect(await readReferral(f.db, colleague, receiving, referral.id)).toMatchObject({ payload });
  await f.admin.query("update workspace_members set role_id = 'viewer' where tenant_id = $1 and user_id = $2", [receiving, colleague]);
  await expect(readReferral(f.db, colleague, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
});

it("accepts atomically with CRM, creates purpose and source without copying the note, and withdraws post-handoff", async () => {
  const count = async () => (await f.admin.query(`select (select count(*) from jobs)::int as jobs,
    (select count(*) from outbox_events)::int as outbox`)).rows[0];
  const previous = await count();
  const { referral, subjectAccess } = await submit();
  const notices = await referralNotices(f.db, liaison, receiving);
  expect(notices).toEqual([expect.objectContaining({ referralId: referral.id, kind: "sent", readAt: null })]);
  const [notice] = notices as Array<{ id: string }>;
  expect(await referralNotices(f.db, liaison, receiving, notice.id)).toEqual({ read: true });
  await expect(decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 2 })).rejects.toMatchObject({ status: 409 });
  const accepted = await decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1, addToCrm: true });
  expect(accepted).toMatchObject({ state: "accepted", version: 2, responsibleTenant: receiving });
  expect(await decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1, addToCrm: true })).toEqual(accepted);
  await expect(decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1 })).rejects.toMatchObject({ status: 409 });
  const rows = await f.admin.query(`select c.name, c.notes, e.purpose, e.source, e.status from contacts c
    join contact_consents e on (e.tenant_id,e.contact_id) = (c.tenant_id,c.id) where c.tenant_id = $1`, [receiving]);
  expect(rows.rows).toEqual([{ name: payload.firstName, notes: "", purpose: "church_referral_follow_up", source: `Referral from ${sendingName}`, status: "granted" }]);
  expect(await referralNotices(f.db, sender, sending)).toEqual([expect.objectContaining({ referralId: referral.id, kind: "accepted" })]);
  await expect(decideReferral(f.db, sender, sending, referral.id, { action: "withdraw", version: 2 })).rejects.toMatchObject({ status: 409 });
  expect(await referralSubjectRights(f.db, null, subjectAccess, true)).toMatchObject({ state: "withdrawn", responsibleTenant: receiving });
  await expect(readReferral(f.db, liaison, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  expect((await f.admin.query("select status from contact_consents where tenant_id = $1 order by recorded_at", [receiving])).rows)
    .toEqual([{ status: "granted" }, { status: "withdrawn" }]);
  expect((await f.admin.query("select * from church_referral_secrets where referral_id = $1", [referral.id])).rows).toEqual([]);
  expect(JSON.stringify((await f.admin.query("select * from church_referral_audit where referral_id = $1", [referral.id])).rows)).not.toContain(payload.note);
  expect(await count()).toEqual(previous);
  expect(outbound).not.toHaveBeenCalled();
});

it("reuses a CRM identity, rolls back acceptance if encryption fails, and clears referral evidence on CRM erasure", async () => {
  const existing = await createContact(f.db, receiver, receiving, { name: "Synthetic existing name", email: payload.contact.value });
  const { referral } = await submit();
  vi.stubEnv("CRM_CONTACT_KEK_V1", "");
  try {
    await expect(decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1, addToCrm: true })).rejects.toThrow();
  } finally { vi.stubEnv("CRM_CONTACT_KEK_V1", "25".repeat(32)); }
  expect((await listReferrals(f.db, liaison, receiving, "inbox")).items).toEqual([{ ...referral, counterpartName: sendingName }]);
  expect((await f.admin.query("select action from church_referral_audit where referral_id = $1 and action = 'accepted'", [referral.id])).rows).toEqual([]);
  await decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1, addToCrm: true });
  const copied = (await f.admin.query("select contact_id from contact_consents where tenant_id = $1 and purpose = 'church_referral_follow_up'", [receiving])).rows;
  expect(copied).toEqual([{ contact_id: existing.id }]);
  await eraseContact(f.db, receiver, receiving, existing.id);
  await expect(readReferral(f.db, liaison, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  expect((await f.admin.query("select * from church_referral_secrets where referral_id = $1", [referral.id])).rows).toEqual([]);
});

it("declines idempotently and withdraws open referrals and their data on either unlink or verification loss", async () => {
  const declined = (await submit()).referral;
  const pending = (await submit()).referral;
  const outcome = await decideReferral(f.db, liaison, receiving, declined.id, { action: "decline", version: 1 });
  expect(outcome).toMatchObject({ state: "declined", responsibleTenant: sending });
  expect(await decideReferral(f.db, liaison, receiving, declined.id, { action: "decline", version: 1 })).toEqual(outcome);
  await expect(decideReferral(f.db, liaison, receiving, declined.id, { action: "accept", version: 2 })).rejects.toMatchObject({ status: 409 });
  await unlinkChurch(f.db, receiver, receiving, link);
  await expect(readReferral(f.db, liaison, receiving, pending.id)).rejects.toMatchObject(inaccessible);
  expect((await f.admin.query("select state from church_referrals where id = $1", [pending.id])).rows).toEqual([{ state: "withdrawn" }]);
  const relink = await requestChurchLink(f.db, sender, sending, { childId: receiving });
  await acceptChurchLink(f.db, receiver, receiving, relink.id, { accept: true });
  const open = (await submit()).referral;
  await staffVerifyChurch(f.db, staff, receiving, { verified: false });
  expect((await f.admin.query("select referral_id from church_referral_secrets where referral_id = any($1)", [[pending.id, open.id]])).rows).toEqual([]);
  expect((await f.admin.query("select state from church_referrals where id = $1", [open.id])).rows).toEqual([{ state: "withdrawn" }]);
  // Data minimisation (founder, 10 Dec 2026): after a decline the receiving church can no longer open the referral.
  await expect(readReferral(f.db, liaison, receiving, declined.id)).rejects.toMatchObject(inaccessible);
  expect((await listReferrals(f.db, sender, sending, "outbox")).items).toContainEqual(expect.objectContaining({ id: declined.id, state: "declined" }));
});

it("checks referral staff through access_role: restricted Connect access stops sending and a narrowed liaison loses eligibility", async () => {
  // A collaborator with Connect manage access can send until the grant is narrowed to view.
  const handoff = await prepare("verbal", collaborator);
  await f.admin.query("update workspace_member_access set level = 'view' where tenant_id = $1 and user_id = $2 and area = 'connect'", [sending, collaborator]);
  await expect(referralDestinations(f.db, collaborator, sending)).rejects.toMatchObject(inaccessible);
  await expect(prepare("verbal", collaborator)).rejects.toMatchObject(inaccessible);
  await expect(sendReferral(f.db, collaborator, handoff)).rejects.toMatchObject(inaccessible);
  await f.admin.query("delete from workspace_member_access where tenant_id = $1 and user_id = $2", [sending, collaborator]);
  await expect(prepare("verbal", collaborator)).rejects.toMatchObject(inaccessible);

  // A receiving collaborator needs Connect manage access to be appointed and to stay eligible as liaison.
  await f.admin.query("insert into workspace_members(tenant_id, user_id, role_id) values ($1,$2,'collaborator')", [receiving, receivingCollaborator]);
  await expect(referralLiaisons(f.db, admin, receiving, { userIds: [receivingCollaborator] })).rejects.toMatchObject({ status: 400 });
  await f.admin.query("insert into workspace_member_access(tenant_id, user_id, area, level, granted_by) values ($1,$2,'connect','manage',$3)",
    [receiving, receivingCollaborator, receiver]);
  await referralLiaisons(f.db, admin, receiving, { userIds: [receivingCollaborator] });
  const { referral } = await submit();
  expect(await readReferral(f.db, receivingCollaborator, receiving, referral.id)).toMatchObject({ payload });
  expect(await referralNotices(f.db, receivingCollaborator, receiving)).toHaveLength(1);

  // Narrowing the grant ends eligibility at once: no payload, no inbox, no destination, no new handoff.
  await f.admin.query("update workspace_member_access set level = 'view' where tenant_id = $1 and user_id = $2 and area = 'connect'", [receiving, receivingCollaborator]);
  await expect(readReferral(f.db, receivingCollaborator, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  await expect(listReferrals(f.db, receivingCollaborator, receiving, "inbox")).rejects.toMatchObject(inaccessible);
  await expect(decideReferral(f.db, receivingCollaborator, receiving, referral.id, { action: "accept", version: 1 })).rejects.toMatchObject(inaccessible);
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await expect(inviteToReferral(f.db, sender, sending, { receivingTenant: receiving })).rejects.toMatchObject(inaccessible);
  await expect(referralLiaisons(f.db, admin, receiving)).resolves.toEqual({ liaisons: [] });

  // The access change path (grants, then role) removes the appointment and its notices; the referral stays pending with the sender.
  await f.admin.query("update workspace_members set role_id = 'collaborator' where tenant_id = $1 and user_id = $2", [receiving, receivingCollaborator]);
  expect((await f.admin.query("select user_id from church_referral_liaisons where tenant_id = $1", [receiving])).rows).toEqual([]);
  expect((await f.admin.query("select count(*)::int as n from church_referral_notices where tenant_id = $1 and recipient_user_id = $2",
    [receiving, receivingCollaborator])).rows).toEqual([{ n: 0 }]);
  expect((await f.admin.query("select count(*)::int as n from church_referral_audit where tenant_id = $1 and liaison_user_id = $2 and action = 'liaison_removed'",
    [receiving, receivingCollaborator])).rows).toEqual([{ n: 1 }]);
  expect((await listReferrals(f.db, sender, sending, "outbox")).items).toEqual([expect.objectContaining({ id: referral.id, state: "sent", responsibleTenant: sending })]);
});

it("serializes acceptance, subject withdrawal and retries through separate PostgreSQL connections", async () => {
  const { referral } = await submit("device");
  const pool = new Pool({ connectionString: f.appURL, max: 1 });
  const second = drizzle(pool, { schema });
  try {
    const [accept, withdrawal] = await Promise.allSettled([
      decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1 }),
      referralSubjectRights(second, subject, { id: referral.id }, true),
    ]);
    expect(withdrawal.status).toBe("fulfilled");
    if (accept.status === "rejected") expect(accept.reason).toMatchObject({ status: 409 });
    const row = (await f.admin.query("select state, version, accepted_at from church_referrals where id = $1", [referral.id])).rows[0];
    expect(row).toMatchObject({ state: "withdrawn", version: accept.status === "fulfilled" ? 3 : 2 });
    expect(Boolean(row.accepted_at)).toBe(accept.status === "fulfilled");
    await expect(readReferral(f.db, liaison, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  } finally { await pool.end(); }
});

it("blocks all reads at the deadline and erases each state in bounded restartable batches", async () => {
  const sent = await submit("device");
  const accepted = (await submit()).referral;
  const declined = (await submit()).referral;
  const withdrawn = (await submit()).referral;
  const fresh = (await submit()).referral;
  await decideReferral(f.db, liaison, receiving, accepted.id, { action: "accept", version: 1 });
  await decideReferral(f.db, liaison, receiving, declined.id, { action: "decline", version: 1 });
  const result = await decideReferral(f.db, sender, sending, withdrawn.id, { action: "withdraw", version: 1 });
  expect(result).toMatchObject({ state: "withdrawn", responsibleTenant: sending });
  const ids = [sent.referral.id, accepted.id, declined.id, withdrawn.id];
  await expire(ids);
  for (const id of ids) await expect(readReferral(f.db, liaison, receiving, id)).rejects.toMatchObject(inaccessible);
  await expect(decideReferral(f.db, liaison, receiving, sent.referral.id, { action: "accept", version: 1 })).rejects.toMatchObject(inaccessible);
  await expect(referralSubjectRights(f.db, subject, { id: sent.referral.id }, false)).rejects.toMatchObject(inaccessible);
  expect((await listReferrals(f.db, sender, sending, "outbox")).items).toEqual([{ ...fresh, counterpartName: receivingName }]);
  expect((await listReferrals(f.db, liaison, receiving, "inbox")).items).toEqual([{ ...fresh, counterpartName: sendingName }]);
  expect(await referralNotices(f.db, sender, sending)).toEqual([]);
  expect(await churchReferralRetention(f.workerPool, false)).toMatchObject({ deleted: 0, backlog: true, stale: true });
  const sweep = () => f.workerPool.query("select public.church_referral_retention(true, 1) as result");
  expect((await sweep()).rows[0].result).toMatchObject({ deleted: 1, backlog: true });
  expect(await churchReferralRetention(f.workerPool, true, 1)).toMatchObject({ deleted: 3, backlog: false });
  expect(await churchReferralRetention(f.workerPool, true, 1)).toMatchObject({ deleted: 0, stale: false });
  for (const [table, column] of [["church_referrals", "id"], ["church_referral_secrets", "referral_id"], ["church_referral_audit", "referral_id"], ["church_referral_notices", "referral_id"]]) {
    expect((await f.admin.query(`select * from ${table} where ${column} = any($1)`, [ids])).rows).toEqual([]);
  }
  expect(await readReferral(f.db, liaison, receiving, fresh.id)).toMatchObject({ state: "sent" });
  expect((await f.admin.query("select action, count(*)::int as n from church_referral_audit where tenant_id = $1 and referral_id is null group by action", [sending])).rows)
    .toEqual(expect.arrayContaining([{ action: "erased", n: 4 }, { action: "expired", n: 1 }]));
});

it("rechecks the deadline after waiting on the referral lock", async () => {
  const { referral } = await submit();
  const [{ pid }] = (await f.pool.query("select pg_backend_pid() as pid")).rows;
  await f.admin.query("begin");
  try {
    await expire([referral.id]);
    // The application initially sees the old version. Acceptance blocks on the admin session's row lock.
    const attempt = decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1 })
      .then(result => ({ result }), error => ({ error }));
    await vi.waitFor(async () => {
      const locks = await f.admin.query("select 1 from pg_locks where pid = $1 and not granted", [pid]);
      expect(locks.rowCount).toBeGreaterThan(0);
    });
    await f.admin.query("commit");
    expect(await attempt).toMatchObject({ error: inaccessible });
  } finally { await f.admin.query("rollback"); }
});

it("exports subject data and erases their evidence on self-serve account deletion", async () => {
  const { referral } = await submit("device", eraseSubject);
  const data = await exportMyData(f.db, null, eraseSubject);
  expect(data.consents.churchReferrals).toEqual([expect.objectContaining({ payload, referral })]);
  const unrelated = await exportMyData(f.db, null, stranger);
  expect(unrelated.consents.churchReferrals).toEqual([]);
  await deleteMyAccount(f.db, eraseSubject, new Date(), { confirm: "DELETE" }, null);
  await expect(readReferral(f.db, liaison, receiving, referral.id)).rejects.toMatchObject(inaccessible);
  expect((await f.admin.query("select * from church_referral_secrets where referral_id = $1", [referral.id])).rows).toEqual([]);
  expect((await f.admin.query("select * from church_referral_audit where actor_id = $1", [eraseSubject])).rows).toEqual([]);
});

it("supports ID-only spam review and pause, and caps sending at 20 in a UTC day", async () => {
  const input = await prepare();
  const { referral } = await sendReferral(f.db, sender, input);
  await expect(decideReferral(f.db, receiver, receiving, referral.id, { action: "spam" })).rejects.toMatchObject(inaccessible);
  expect(await decideReferral(f.db, liaison, receiving, referral.id, { action: "spam" })).toEqual({ reported: true });
  await decideReferral(f.db, liaison, receiving, referral.id, { action: "spam" });
  await expect(reviewChurchReferrals(f.db, receiver, { action: "queue", after: null })).rejects.toMatchObject(inaccessible);
  expect(await reviewChurchReferrals(f.db, reviewer, { action: "queue", after: null })).toMatchObject({
    items: [{ referralId: referral.id, sendingTenant: sending, receivingTenant: receiving, paused: false }],
  });
  await expect(reviewChurchReferrals(f.db, reviewer, { action: "pause", tenant: sending, paused: true })).rejects.toMatchObject(inaccessible);
  const waiting = await prepare();
  await reviewChurchReferrals(f.db, staff, { action: "pause", tenant: sending, paused: true });
  await expect(sendReferral(f.db, sender, waiting)).rejects.toMatchObject(inaccessible);
  expect((await referralDestinations(f.db, sender, sending)).items).toEqual([]);
  await reviewChurchReferrals(f.db, staff, { action: "pause", tenant: sending, paused: false });
  await sendReferral(f.db, sender, waiting);
  for (let i = 2; i < 20; i++) await submit();
  // Let an existing quote through the invitation layer to exercise the send cap itself.
  await f.admin.query("delete from church_referral_limits where scope = $1", [`invite:${sending}`]);
  const over = await prepare();
  await expect(sendReferral(f.db, sender, over)).rejects.toMatchObject({ cause: { code: "P0429" } });
  expect((await f.admin.query("select count(*)::int as n from church_referrals where sending_tenant = $1", [sending])).rows).toEqual([{ n: 20 }]);
  expect(await sendReferral(f.db, sender, input)).toMatchObject({ referral });
});

it("names the other church in the lists and the detail, shows no name for an unpublished church and keeps the person out of the lists", async () => {
  const { referral } = await submit();
  const keys = ["id", "state", "version", "sentAt", "expiresAt", "decidedAt", "acceptedAt", "responsibleTenant", "counterpartName"].sort();
  const [outbox] = (await listReferrals(f.db, sender, sending, "outbox")).items;
  const [inbox] = (await listReferrals(f.db, liaison, receiving, "inbox")).items;
  expect(outbox).toMatchObject({ id: referral.id, counterpartName: receivingName });
  expect(inbox).toMatchObject({ id: referral.id, counterpartName: sendingName });
  for (const row of [outbox, inbox]) {
    expect(Object.keys(row).sort()).toEqual(keys);
    for (const secret of [payload.firstName, payload.contact.value, payload.note]) expect(JSON.stringify(row)).not.toContain(secret);
  }
  // The other ministry, its liaison and a sender who is not a liaison see nothing of this referral.
  await referralLiaisons(f.db, stranger, other, { userIds: [liaison] });
  expect((await listReferrals(f.db, liaison, other, "inbox")).items).toEqual([]);
  expect((await listReferrals(f.db, stranger, other, "outbox")).items).toEqual([]);
  await expect(listReferrals(f.db, sender, receiving, "outbox")).rejects.toMatchObject(inaccessible);
  await expect(listReferrals(f.db, sender, sending, "inbox")).rejects.toMatchObject(inaccessible);
  await expect(listReferrals(f.db, stranger, receiving, "inbox")).rejects.toMatchObject(inaccessible);

  // The sending church withdraws its public name: the inbox and the detail show no name; the consent keeps the shown name.
  await f.admin.query("update ministry_profile_fields set visibility = 'staff' where tenant_id = $1 and field = 'name'", [sending]);
  expect((await listReferrals(f.db, liaison, receiving, "inbox")).items).toEqual([expect.objectContaining({ id: referral.id, counterpartName: null })]);
  expect(await readReferral(f.db, liaison, receiving, referral.id)).toMatchObject({ counterpartName: null, sendingName, payload });
  await f.admin.query("update ministry_profile_fields set visibility = 'public' where tenant_id = $1 and field = 'name'", [sending]);
  expect(await readReferral(f.db, liaison, receiving, referral.id)).toMatchObject({ counterpartName: sendingName });

  // The receiving church unpublishes: its pending referral is withdrawn and the sent list keeps the row with no name.
  await f.admin.query("update ministry_profiles set published = false where tenant_id = $1", [receiving]);
  expect((await listReferrals(f.db, sender, sending, "outbox")).items)
    .toEqual([expect.objectContaining({ id: referral.id, state: "withdrawn", counterpartName: null })]);

  // The name helper is private, and the list restores every setting on success and refusal.
  await expect(f.pool.query("select public.church_referral_counterpart_name($1)", [sending])).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select public.church_referral_counterpart_name($1)", [sending])).rejects.toMatchObject({ code: "42501" });
  await withUser(f.db, sender, async tx => {
    await tx.execute(sql`select set_config('app.church_referral', 'outer', true), set_config('app.church_referral_crm', 'prior', true),
      set_config('app.tenant_id', ${other}, true)`);
    for (const [tenant, side] of [[sending, "outbox"], [sending, "inbox"], [receiving, "outbox"]] as const) {
      await tx.execute(sql`select public.church_referral_list(${tenant}::uuid, ${side}, null, null)`);
      expect((await tx.execute(sql`select current_setting('app.church_referral') as scope, current_setting('app.church_referral_crm') as crm,
        current_setting('app.user_id') as actor, current_setting('app.tenant_id') as tenant`)).rows)
        .toEqual([{ scope: "outer", crm: "prior", actor: sender, tenant: other }]);
    }
  });
});

it("denies base tables and private functions and restores all settings on success and refusal", async () => {
  const { referral } = await submit();
  await expect(withUser(f.db, liaison, async tx => {
    await tx.execute(sql`select set_config('app.church_referral', 'on', true)`);
    return tx.execute(sql`select * from public.church_referral_secrets`);
  })).rejects.toMatchObject({ cause: { code: "42501" } });
  await expect(f.pool.query("select public.church_referral_connection($1,$2,$3)", [sending, receiving, link])).rejects.toMatchObject({ code: "42501" });
  await expect(f.pool.query("select public.church_referral_retention(true, 1)")).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select * from church_referral_secrets")).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select public.church_referral_action($1,$2,'read',null,false)", [receiving, referral.id])).rejects.toMatchObject({ code: "42501" });
  await withUser(f.db, liaison, async tx => {
    await tx.execute(sql`select set_config('app.church_referral', 'outer', true), set_config('app.church_referral_crm', 'prior', true),
      set_config('app.tenant_id', ${other}, true)`);
    for (const id of [referral.id, missingId]) {
      await tx.execute(sql`select public.church_referral_action(${receiving}::uuid, ${id}::uuid, 'read', null, false)`);
      expect((await tx.execute(sql`select current_setting('app.church_referral') as scope, current_setting('app.church_referral_crm') as crm,
        current_setting('app.user_id') as actor, current_setting('app.tenant_id') as tenant`)).rows)
        .toEqual([{ scope: "outer", crm: "prior", actor: liaison, tenant: other }]);
    }
  });
  await f.admin.query("begin");
  try {
    await f.admin.query(`set local role ${f.migrationOwner}`);
    expect((await f.admin.query("select * from public.church_referral_secrets")).rows).toEqual([]);
    for (const reset of ["blog_scope_clear", "account_self_reset", "community_definer_reset"]) {
      await f.admin.query("select set_config('app.church_referral', 'on', true), set_config('app.church_referral_crm', $1, true)", [receiving]);
      await f.admin.query(`select public.${reset}()`);
      expect((await f.admin.query("select current_setting('app.church_referral') as scope, current_setting('app.church_referral_crm') as crm")).rows)
        .toEqual([{ scope: "", crm: "" }]);
    }
  } finally { await f.admin.query("rollback"); }
});

it("adds a referral to the CRM from the function only for the receiving ministry's liaison", async () => {
  const { referral } = await submit();
  await decideReferral(f.db, liaison, receiving, referral.id, { action: "accept", version: 1 });
  const contact = (await createContact(f.db, receiver, receiving, { name: "Synthetic already known", email: "referral.contact@example.invalid" })).id;
  const hash = (await f.admin.query("select lookup_hash from contact_identifiers where tenant_id = $1 and contact_id = $2 and kind = 'email'", [receiving, contact])).rows[0].lookup_hash;
  // The function also wants the server's "crm_requested" line written in the same transaction, so each caller gets one: what is left to refuse them is who they are.
  const ask = async (user: string, tenantId: string) => {
    const client = await f.admin.connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      await client.query("insert into church_referral_audit(tenant_id, referral_id, actor_id, action) values ($1,$2,$3,'crm_requested')", [receiving, referral.id, user]);
      await client.query("set local session_replication_role = origin");
      await client.query("set local role harvest_app");
      await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [user, tenantId]);
      return (await client.query("select public.church_referral_add_crm($1,$2,$3,$4,'Synthetic','email','Synthetic',ARRAY[$5]::text[],'x','{}'::jsonb) as added",
        [tenantId, referral.id, randomUUID(), randomUUID(), hash])).rows[0].added as boolean;
    } finally { await client.query("rollback"); client.release(); }
  };
  expect(await ask(liaison, receiving)).toBe(true);
  for (const [user, tenantId] of [[stranger, receiving], [stranger, other], [liaison, other], [sender, sending], [member, sending]]) {
    expect([user, await ask(user, tenantId)]).toEqual([user, false]);
  }
});

it("its referral functions answer only the receiving church's own liaison, even when called straight from the database", async () => {
  const { referral } = await submit();
  const read = sql`select public.church_referral_action(${receiving}::uuid, ${referral.id}::uuid, 'read', null, false) as result`;
  const notices = sql`select public.church_referral_notifications(${receiving}::uuid, null) as result`;
  const answer = async (user: string, query: typeof read) => (await callAs<{ result: unknown }>(f.db, { user, ministry: receiving }, query))[0].result;
  expect(await answer(liaison, read)).not.toBeNull();
  expect(Array.isArray(await answer(liaison, notices))).toBe(true);
  expect(await answer(stranger, read)).toBeNull();
  expect(await answer(stranger, notices)).toBeNull();
});
