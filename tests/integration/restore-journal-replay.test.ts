import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { removeMember } from "@/server/access";
import { deleteMyAccount } from "@/server/account-deletion";
import { enterCommunity } from "@/server/community-joining";
import { moderateMember } from "@/server/community-moderation";
import { createCommunity } from "@/server/communities";
import { createCampaign } from "@/server/campaigns";
import { publishIntakeForm, readIntakeManifest, submitIntake, applyIntakeRights } from "@/server/connect-intake";
import { createConnectLink, transitionConnectLink } from "@/server/connect-links";
import { eraseConnectResponse } from "@/server/connect-responses";
import { createContact, eraseContact, recordConsent } from "@/server/contacts";
import { mergeContacts } from "@/server/crm-merge";
import { setContactRestriction } from "@/server/crm-restrictions";
import { writeNote } from "@/server/personal-notes";
import { writePrayer } from "@/server/personal-prayers";
import { openBatch } from "@/server/restore-journal/crypto";
import { directoryStore, exportJournal } from "@/server/restore-journal/export";
import { assertConnectionHost, markRestoredCopy, replayJournal, rowsToReplay } from "@/server/restore-journal/replay";
import type { JournalBatch } from "@/server/restore-journal/crypto";
import { createWorkspace, putMember } from "@/server/workspaces";
import { testDatabase } from "../database";

// U01-11: acts done after a copy was taken are done again on that copy. A real second database, copied from the first. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "replay-owner", member = "replay-member", visitor = "replay-visitor", leaver = "replay-leaver", slug = "synthetic-replay";
const key = randomBytes(32);
let f: Awaited<ReturnType<typeof testDatabase>>, root: string, tenant: string, community: string;
let spare: string, flip: string, subscriber: string, list: string, withdrawnResponse: string, erasedResponse: string;
const withdrawnReferral = "11111111-1111-4111-8111-111111111111", erasedReferral = "22222222-2222-4222-8222-222222222222";
// `copy` is the operator's login (the restricted owner); `look` reads everything, for the assertions.
let copy: Pool, look: Pool, copyName: string, restorePoint: Date;
let chained: string, gone: string, granted: string, limited: string, kept: string, noteId: string, sourceId: string, lateGrant: string;
let batches: JournalBatch[];
// Notes and prayers of an account that stays: one of each is deleted afterwards, one of each is not.
let staying: { deletedNote: string; keptNote: string; deletedPrayer: string; keptPrayer: string };

const person = async (name: string) => (await createContact(f.db, owner, tenant, { name }));
const consent = (contact: string, status: "granted" | "withdrawn") =>
  recordConsent(f.db, owner, tenant, contact, { purpose: "newsletter", channel: "email", status, noticeVersion: "notice-v1", source: "Synthetic", evidence: "Synthetic" });
/** A synthetic Connect response with a granted newsletter choice, and what the person keeps to change it. */
async function connectResponse(campaign: string, email: string) {
  const form = await publishIntakeForm(f.db, owner, tenant, campaign, { name: "Synthetic form", notice: "Synthetic notice", retentionDays: 30,
    purposes: ["newsletter"], definition: { kind: "connect-intake-v1", syntheticOnly: true, preferredName: false, followUpChannel: "email" } });
  const link = await createConnectLink(f.db, owner, tenant, campaign, { formVersionId: form.id });
  await transitionConnectLink(f.db, owner, tenant, campaign, link.id, { action: "publish" });
  const manifest = (await readIntakeManifest(f.db, "qr", link.publicCode))!;
  await submitIntake(f.db, "qr", link.publicCode, { submissionId: randomUUID(), receiptToken: manifest.receiptToken, stamp: manifest.stamp,
    capability: manifest.capability, purposes: ["newsletter"], email });
  const id = (await f.admin.query("select id from campaign_responses order by submitted_at desc, id limit 1")).rows[0].id as string;
  return { id, receiptToken: manifest.receiptToken };
}
/** Rows whose parents these tests do not need: inserted with the superuser's foreign keys and triggers off. */
async function raw(statements: [string, unknown[]][]) {
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    for (const [statement, values] of statements) await client.query(statement, values);
  } finally { await client.query("set session_replication_role = origin").catch(() => undefined); client.release(); }
}
async function copyOf(source: string, server: Pool) {
  const name = `harvest_test_copy_${randomBytes(6).toString("hex")}`;
  for (let attempt = 0; ; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    try { await server.query(`create database ${name} template ${source} owner ${f.migrationOwner}`); return name; }
    catch (error) { if ((error as { code?: string }).code !== "55006" || attempt > 30) throw error; }
  }
}
const urlOf = (name: string, from = f.admin.options.connectionString!) => { const url = new URL(from); url.pathname = `/${name}`; return url.toString(); };
const inCopy = async <T extends Record<string, unknown>>(query: string, values: unknown[] = []) => (await look.query<T>(query, values)).rows;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic");
  vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "a".repeat(64));
  vi.stubEnv("DATABASE_URL", f.appURL);
  root = await mkdtemp(join(tmpdir(), "harvest-replay-"));
  await f.db.insert(users).values([owner, member, visitor, leaver].map((id) => ({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Synthetic replay ministry", "church")).tenantId;
  community = (await createCommunity(f.db, owner, tenant, { name: "Synthetic replay", slug })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = true where id = $1", [community]);
  await enterCommunity(f.db, visitor, slug, { rulesVersion: 0, adult: true });
  await putMember(f.db, owner, tenant, member + "@example.invalid", "member");
  gone = (await person("Synthetic erased")).id;
  granted = (await person("Synthetic withdraws")).id;
  await consent(granted, "granted");
  limited = (await person("Synthetic limited")).id;
  kept = (await person("Synthetic kept")).id;
  lateGrant = (await person("Synthetic untouched")).id;
  await consent(lateGrant, "granted");
  chained = (await person("Synthetic chained")).id;
  noteId = (await writeNote(f.db, leaver, { action: "note", title: "Synthetic", body: "Synthetic private note" }) as { id: string }).id;
  const note = async (title: string) => (await writeNote(f.db, visitor, { action: "note", title, body: "Synthetic" }) as { id: string }).id;
  const prayer = async (title: string) => (await writePrayer(f.db, visitor, { action: "create", title, body: "Synthetic" }) as { id: string }).id;
  staying = { deletedNote: await note("Synthetic goes"), keptNote: await note("Synthetic stays"),
    deletedPrayer: await prayer("Synthetic goes"), keptPrayer: await prayer("Synthetic stays") };
  // Withdrawn, then granted again the same day: the copy's newest word is "yes".
  flip = (await person("Synthetic changes their mind")).id;
  await consent(flip, "withdrawn");
  await consent(flip, "granted");
  // Daily community email, a newsletter subscription, two referrals and two Connect responses.
  await f.admin.query("update community_memberships set email_frequency = 'daily' where user_id = $1", [visitor]);
  subscriber = (await person("Synthetic subscriber")).id;
  list = randomUUID();
  const subscription = randomUUID(), audience = randomUUID();
  await raw([
    ["insert into newsletter_lists (tenant_id, id, audience_id, name, created_by) values ($1, $2, $3, 'Synthetic list', $4)", [tenant, list, audience, owner]],
    ["insert into newsletter_subscribers (tenant_id, id, contact_id, created_by) values ($1, $2, $3, $4)", [tenant, subscription, subscriber, owner]],
    ["insert into newsletter_subscriptions (tenant_id, list_id, subscriber_id, state, consent_id, purpose) values ($1, $2, $3, 'subscribed', $4, 'newsletter')", [tenant, list, subscription, randomUUID()]],
    ...[withdrawnReferral, erasedReferral].map((id): [string, unknown[]] => [`insert into church_referrals (id, sending_tenant, receiving_tenant, sender_user_id, link_id, state, version, sent_at, expires_at)
      values ($1, $2, $3, $4, $5, 'sent', 1, now(), now() + interval '2160 hours')`, [id, tenant, randomUUID(), owner, randomUUID()]]),
  ]);
  const campaign = (await createCampaign(f.db, owner, tenant, { name: "Synthetic campaign", type: "conference" }, "synthetic-replay-campaign")).id;
  const toWithdraw = await connectResponse(campaign, "synthetic-one@example.test"), toErase = await connectResponse(campaign, "synthetic-two@example.test");
  withdrawnResponse = toWithdraw.id;
  erasedResponse = toErase.id;
  const earlier = directoryStore(join(root, "earlier"));
  await exportJournal(f.workerPool, earlier, key);

  // The earlier copy. Every pool lets its idle connections go after ten seconds; a template must have none.
  const source = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  const server = new Pool({ connectionString: process.env.TEST_DATABASE_URL ?? f.admin.options.connectionString, max: 1 });
  // Two copies of the same moment: the second stands for restoring again later.
  copyName = await copyOf(source, server);
  spare = await copyOf(source, server);
  await server.end();
  restorePoint = new Date();

  // What happened afterwards.
  await eraseContact(f.db, owner, tenant, gone);
  await consent(granted, "withdrawn");
  await consent(flip, "withdrawn");
  await f.admin.query("update community_memberships set email_frequency = 'off' where user_id = $1", [visitor]);
  await f.admin.query("update newsletter_subscriptions set state = 'unsubscribed' where list_id = $1", [list]);
  await f.admin.query("update newsletter_subscribers set suppressed = true where contact_id = $1", [subscriber]);
  await f.admin.query("update church_referrals set state = 'withdrawn', decided_at = now() where id = $1", [withdrawnReferral]);
  await f.admin.query("delete from church_referrals where id = $1", [erasedReferral]);
  await applyIntakeRights(f.db, { receiptToken: toWithdraw.receiptToken, action: "withdraw", purpose: "newsletter" });
  await eraseConnectResponse(f.db, owner, tenant, erasedResponse);
  await setContactRestriction(f.db, owner, tenant, limited, { restricted: true });
  // A person new since the copy, restricted, then merged into one the copy knows.
  const fresh = await person("Synthetic newer");
  sourceId = fresh.id;
  await setContactRestriction(f.db, owner, tenant, fresh.id, { restricted: true });
  const target = (await f.admin.query("select version from contacts where id = $1", [kept])).rows[0].version as number;
  const version = (await f.admin.query("select version from contacts where id = $1", [fresh.id])).rows[0].version as number;
  await mergeContacts(f.db, owner, tenant, kept, { sourceId: fresh.id, targetVersion: target, sourceVersion: version });
  // The other way round: the copy knows the person only as the source. They are merged into a record made since, which is then erased.
  const successor = await person("Synthetic successor");
  const versions = async (id: string) => (await f.admin.query("select version from contacts where id = $1", [id])).rows[0].version as number;
  await mergeContacts(f.db, owner, tenant, successor.id, { sourceId: chained, targetVersion: await versions(successor.id), sourceVersion: await versions(chained) });
  await eraseContact(f.db, owner, tenant, successor.id);
  await moderateMember(f.db, owner, slug, { userId: visitor, action: "ban" });
  await removeMember(f.db, owner, tenant, member);
  await writeNote(f.db, leaver, { action: "delete", id: noteId, version: 1 });
  await writeNote(f.db, visitor, { action: "delete", id: staying.deletedNote, version: 1 });
  await writePrayer(f.db, visitor, { action: "delete", id: staying.deletedPrayer, version: 1 });
  await deleteMyAccount(f.db, leaver, new Date(), { confirm: "DELETE" }, null);

  const later = directoryStore(join(root, "later"));
  await exportJournal(f.workerPool, later, key);
  batches = await Promise.all((await later.list()).map(async ({ name }) => openBatch(key, name, await later.get(name))));

  copy = new Pool({ connectionString: urlOf(copyName), max: 1, options: `-c role=${f.migrationOwner}` });
  look = new Pool({ connectionString: urlOf(copyName), max: 1 });
}, 240_000);
afterAll(async () => {
  await copy?.end();
  await look?.end();
  for (const name of [copyName, spare]) if (name) await f.admin.query(`drop database ${name}`);
  await f?.close();
  await rm(root, { recursive: true, force: true });
});

const onCopy = async <T>(run: (client: PoolClient) => Promise<T>) => { const client = await copy.connect(); try { return await run(client); } finally { client.release(); } };
const mark = () => onCopy((client) => markRestoredCopy(client, copyName, restorePoint));
const replay = () => onCopy((client) => replayJournal(client, copyName, batches));
const forced = () => inCopy("select count(*)::int as n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity and not relforcerowsecurity");

it("the copy still holds everything that was done afterwards", async () => {
  expect(await inCopy("select id from contacts where id = $1 and erased_at is null", [gone])).toHaveLength(1);
  expect(await inCopy("select 1 from users where id = $1 and email like 'replay-%'", [leaver])).toHaveLength(1);
  expect(await inCopy("select status from community_memberships where user_id = $1", [visitor])).toEqual([{ status: "active" }]);
});

it("refuses a database that has not been marked as a restored copy, changing nothing", async () => {
  await expect(replay()).rejects.toThrow("NOT_A_RESTORED_COPY");
  expect(await inCopy("select id from contacts where id = $1 and erased_at is null", [gone])).toHaveLength(1);
  // The live database is not marked either, and a moment in the future is not a restore point.
  await expect(onCopy((client) => markRestoredCopy(client, copyName, new Date(Date.now() + 60_000)))).rejects.toThrow("RESTORE_POINT_INVALID");
});

it("refuses a host that is not the one in the connection string: a restored branch keeps the database's name", () => {
  const url = "postgresql://owner:secret@copy-host.example.invalid/neondb?sslmode=require";
  expect(() => assertConnectionHost(url, "copy-host.example.invalid")).not.toThrow();
  expect(() => assertConnectionHost(url, "COPY-HOST.example.invalid")).not.toThrow();
  expect(() => assertConnectionHost(url, "live-host.example.invalid")).toThrow("WRONG_HOST");
  // A query parameter can send the connection somewhere else than the address shows.
  expect(() => assertConnectionHost(`${url}&host=live-host.example.invalid`, "copy-host.example.invalid")).toThrow("WRONG_HOST");
});

it("refuses a wrong database name and a database the application is connected to, before touching anything", async () => {
  await expect(onCopy((client) => markRestoredCopy(client, "harvest", restorePoint))).rejects.toThrow("DATABASE_NAME_MISMATCH");
  await mark();
  await expect(onCopy((client) => replayJournal(client, "harvest", batches))).rejects.toThrow("DATABASE_NAME_MISMATCH");
  const app = new Pool({ connectionString: urlOf(copyName, f.appURL), max: 1 });
  try {
    await app.query("select 1");
    await expect(replay()).rejects.toThrow("APPLICATION_CONNECTED");
    await expect(mark()).rejects.toThrow("APPLICATION_CONNECTED");
  } finally { await app.end(); }
  expect(await inCopy("select id from contacts where id = $1 and erased_at is null", [gone])).toHaveLength(1);
});

it("does every act again, blocks nothing and leaves row security as it was", async () => {
  const before = await forced();
  await mark();
  const result = await replay();
  expect(result.blocked).toEqual({});
  expect(result.applied).toMatchObject({ contact_erased: expect.any(Number), consent_withdrawn: 2, account_deleted: 1, community_member_banned: 1,
    community_email_off: 1, newsletter_list_unsubscribed: 1, newsletter_blocked: 1, referral_withdrawn: 1, referral_erased: 1,
    connect_response_withdrawn: 1, connect_response_erased: 1 });
  // Counts and kinds only.
  expect(JSON.stringify({ ...result, fileKeys: [] })).not.toMatch(/replay-|Synthetic|[0-9a-f]{8}-[0-9a-f]{4}/);
  expect(await inCopy("select restored_to from restore_epoch")).toEqual([{ restored_to: null }]);

  expect(await inCopy("select 1 from contacts where id in ($1, $2)", [gone, chained])).toEqual([]);
  expect(await inCopy("select 1 from contacts where name = 'Synthetic chained'")).toEqual([]);
  expect(await inCopy("select count(*)::int as n from contacts where name = 'Synthetic erased'")).toEqual([{ n: 0 }]);
  expect(await inCopy("select status from contact_consents where contact_id = $1 order by recorded_at desc limit 1", [granted])).toEqual([{ status: "withdrawn" }]);
  expect(await inCopy("select contact_id from crm_contact_restrictions order by contact_id"))
    .toEqual([limited, kept].toSorted().map((contact_id) => ({ contact_id })));
  expect(await inCopy("select status from community_memberships where user_id = $1", [visitor])).toEqual([{ status: "banned" }]);
  expect(await inCopy("select 1 from workspace_members where user_id in ($1, 'restore-replay')", [member])).toEqual([]);
  expect(await inCopy("select 1 from personal_notes where id = $1", [noteId])).toEqual([]);
  // Deleted by someone whose account stays: only what they deleted is gone.
  expect(result.applied).toMatchObject({ own_note_deleted: expect.any(Number), own_prayer_deleted: 1 });
  expect(await inCopy("select id from personal_notes where user_id = $1", [visitor])).toEqual([{ id: staying.keptNote }]);
  expect(await inCopy("select id from personal_prayers where user_id = $1", [visitor])).toEqual([{ id: staying.keptPrayer }]);
  expect(await inCopy("select name, email from users where id = $1", [leaver])).toEqual([{ name: "", email: expect.stringMatching(/^deleted-.*@deleted\.invalid$/) }]);
  // Withdrawn again after a same-day grant: the newest word is "no".
  expect(await inCopy("select status from contact_consents where contact_id = $1 order by recorded_at desc, occurred_at desc limit 1", [flip])).toEqual([{ status: "withdrawn" }]);
  expect(await inCopy("select email_frequency from community_memberships where user_id = $1", [visitor])).toEqual([{ email_frequency: "off" }]);
  expect(await inCopy("select state from newsletter_subscriptions where list_id = $1", [list])).toEqual([{ state: "unsubscribed" }]);
  expect(await inCopy("select suppressed from newsletter_subscribers where contact_id = $1", [subscriber])).toEqual([{ suppressed: true }]);
  expect(await inCopy("select id, state from church_referrals")).toEqual([{ id: withdrawnReferral, state: "withdrawn" }]);
  // Erasing a response re-keys it, so nothing is left under the old id.
  expect(await inCopy("select 1 from campaign_responses where id = $1", [erasedResponse])).toEqual([]);
  expect(await inCopy("select count(*)::int as n from campaign_responses where status = 'erased'")).toEqual([{ n: 1 }]);
  expect(await inCopy("select count(*)::int as n from campaign_response_consents where response_id = $1 and status = 'withdrawn'", [withdrawnResponse])).toEqual([{ n: 1 }]);
  // Untouched people are untouched.
  expect(await inCopy("select status from contact_consents where contact_id = $1", [lateGrant])).toEqual([{ status: "granted" }]);
  expect(await inCopy("select 1 from sessions")).toEqual([]);

  expect(await forced()).toEqual(before);
  expect(await inCopy("select tgenabled from pg_trigger where tgname = 'consent_provenance'")).toEqual([{ tgenabled: "O" }]);
  // The record is written again with its own day, so a later restore of this copy does it all once more; no mail was queued by any of it.
  const rows = rowsToReplay(batches, restorePoint);
  const written = await inCopy<{ kind: string }>("select kind from restore_journal order by seq");
  expect(written.map((row) => row.kind)).toEqual(expect.arrayContaining(rows.map((row) => row.kind)));
  expect(written.length).toBeGreaterThanOrEqual(rows.length);
});

it("changes nothing when run a second time", async () => {
  const snapshot = async () => inCopy(`select (select count(*)::int from contacts) as contacts, (select count(*)::int from contact_consents) as consents,
    (select count(*)::int from crm_contact_restrictions) as restrictions, (select count(*)::int from users) as accounts`);
  const before = await snapshot();
  await mark();
  const result = await replay();
  expect(result.blocked).toEqual({});
  expect(await snapshot()).toEqual(before);
});

it("does it all again on a second restore, from the record the first restore wrote", async () => {
  // The first restored copy exports its own record; the same earlier moment is then restored once more.
  const again = directoryStore(join(root, "again"));
  const password = new URL(f.workerURL);
  const worker = new Pool({ connectionString: urlOf(copyName, password.toString()), max: 1 });
  try { await exportJournal(worker, again, key); } finally { await worker.end(); }
  const exported = await Promise.all((await again.list()).map(async ({ name }) => openBatch(key, name, await again.get(name))));
  const second = new Pool({ connectionString: urlOf(spare), max: 1, options: `-c role=${f.migrationOwner}` });
  const client = await second.connect();
  try {
    await markRestoredCopy(client, spare, restorePoint);
    expect((await replayJournal(client, spare, exported)).blocked).toEqual({});
  } finally { client.release(); await second.end(); }
  const read = new Pool({ connectionString: urlOf(spare), max: 1 });
  try {
    expect((await read.query("select count(*)::int as n from contacts where name in ('Synthetic erased', 'Synthetic chained')")).rows).toEqual([{ n: 0 }]);
    expect((await read.query("select name from users where id = $1", [leaver])).rows).toEqual([{ name: "" }]);
    expect((await read.query("select status from community_memberships where user_id = $1", [visitor])).rows).toEqual([{ status: "banned" }]);
    expect((await read.query("select 1 from campaign_responses where id = $1", [erasedResponse])).rows).toEqual([]);
    expect((await read.query("select count(*)::int as n from campaign_response_consents where response_id = $1 and status = 'withdrawn'", [withdrawnResponse])).rows).toEqual([{ n: 1 }]);
  } finally { await read.end(); }
});

it("skips objects exported before the restore point", () => {
  const batch = (exportedAt: string, seq: number) => ({ epoch: "00000000-0000-0000-0000-000000000000", exportedAt,
    rows: [{ seq, kind: "account_deleted", tenant_id: null, scope_id: null, subject_id: "x", into_id: null, purpose: null, channel: null, day: "2026-12-22" }] });
  const at = new Date("2026-12-22T12:00:00Z");
  expect(rowsToReplay([batch("2026-12-22T11:54:59.000Z", 1), batch("2026-12-22T11:55:00.000Z", 2), batch("2026-12-23T00:00:00.000Z", 3)], at).map((row) => row.seq)).toEqual([2, 3]);
});

it("reports an act it cannot do as blocked, keeps the mark, and still does the rest", async () => {
  const act = (seq: number, kind: string, subject_id: string, tenant_id: string | null) =>
    ({ seq, kind, tenant_id, scope_id: null, subject_id, into_id: null, purpose: null, channel: null, day: "2026-12-22" });
  batches = [{ epoch: "00000000-0000-0000-0000-000000000001", exportedAt: new Date().toISOString(),
    rows: [act(900_001, "own_later_thing_deleted", sourceId, tenant), act(900_002, "account_deleted", owner, null)] }];
  await mark();
  expect((await replay()).blocked).toEqual({ "own_later_thing_deleted:unknown_kind": 1, "account_deleted:sole_owner": 1 });
  expect((await inCopy("select restored_to is not null as marked from restore_epoch"))).toEqual([{ marked: true }]);
});

it("stops someone from serving again and writes their block on invitations again", async () => {
  const team = randomUUID(), laterTeam = randomUUID(), record = randomUUID(), planned = randomUUID();
  await inCopy("insert into volunteer_roles (tenant_id, id, name) values ($1, $2, 'Synthetic team'), ($1, $3, 'Synthetic later team')", [tenant, team, laterTeam]);
  await inCopy("insert into volunteers (tenant_id, id, role_id, account_id, start_date) values ($1, $2, $3, $4, '2026-01-01')", [tenant, record, team, visitor]);
  await inCopy("insert into volunteers (tenant_id, id, role_id, account_id, start_date, end_date) values ($1, $2, $3, $4, '2027-06-01', '2027-07-01')", [tenant, planned, laterTeam, visitor]);
  const act = (seq: number, kind: string, subject_id: string) => ({ seq, kind, tenant_id: tenant, scope_id: null, subject_id, into_id: null, purpose: null, channel: null, day: "2026-12-22" });
  batches = [{ epoch: "00000000-0000-0000-0000-000000000002", exportedAt: new Date().toISOString(),
    rows: [act(900_011, "serving_ended", record), act(900_012, "serving_ended", planned), act(900_013, "invite_blocked", visitor)] }];
  await mark();
  expect((await replay()).blocked).toEqual({});
  expect(await inCopy("select end_date::text as end from volunteers where id = any($1) order by start_date", [[record, planned]])).toEqual([{ end: "2026-12-21" }, { end: "2027-05-31" }]);
  expect(await inCopy("select 1 from volunteer_invite_blocks where tenant_id = $1 and account_id = $2", [tenant, visitor])).toHaveLength(1);
});

it("closes a ministry again with its original day, and lifts it again when the undo came after", async () => {
  const act = (seq: number, kind: string, day: string) => ({ seq, kind, tenant_id: tenant, scope_id: null, subject_id: tenant, into_id: null, purpose: null, channel: null, day });
  const run = async (epoch: string, rows: ReturnType<typeof act>[]) => {
    batches = [{ epoch, exportedAt: new Date().toISOString(), rows }];
    await mark();
    expect((await replay()).blocked).toEqual({});
    return inCopy("select (closed_at at time zone 'UTC')::date::text as day from ministry_closings where tenant_id = $1", [tenant]);
  };
  expect(await run("00000000-0000-0000-0000-000000000003", [act(900_021, "ministry_closed", "2026-12-22")])).toEqual([{ day: "2026-12-22" }]);
  expect(await run("00000000-0000-0000-0000-000000000004", [act(900_022, "ministry_reopened", "2026-12-23")])).toEqual([]);
});
