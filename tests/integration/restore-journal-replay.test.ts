import { randomBytes } from "node:crypto";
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
import { createContact, eraseContact, recordConsent } from "@/server/contacts";
import { mergeContacts } from "@/server/crm-merge";
import { setContactRestriction } from "@/server/crm-restrictions";
import { writeNote } from "@/server/personal-notes";
import { openBatch } from "@/server/restore-journal/crypto";
import { directoryStore, exportJournal } from "@/server/restore-journal/export";
import { markRestoredCopy, replayJournal, rowsToReplay } from "@/server/restore-journal/replay";
import type { JournalBatch } from "@/server/restore-journal/crypto";
import { createWorkspace, putMember } from "@/server/workspaces";
import { testDatabase } from "../database";

// U01-11: acts done after a copy was taken are done again on that copy. A real second database, copied from the first. Synthetic data only.
vi.mock("server-only", () => ({}));

const owner = "replay-owner", member = "replay-member", visitor = "replay-visitor", leaver = "replay-leaver", slug = "synthetic-replay";
const key = randomBytes(32);
let f: Awaited<ReturnType<typeof testDatabase>>, root: string, tenant: string, community: string;
// `copy` is the operator's login (the restricted owner); `look` reads everything, for the assertions.
let copy: Pool, look: Pool, copyName: string, restorePoint: Date;
let chained: string, gone: string, granted: string, limited: string, kept: string, noteId: string, sourceId: string, lateGrant: string;
let batches: JournalBatch[];

const person = async (name: string) => (await createContact(f.db, owner, tenant, { name }));
const consent = (contact: string, status: "granted" | "withdrawn") =>
  recordConsent(f.db, owner, tenant, contact, { purpose: "newsletter", channel: "email", status, noticeVersion: "notice-v1", source: "Synthetic", evidence: "Synthetic" });
const inCopy = async <T extends Record<string, unknown>>(query: string, values: unknown[] = []) => (await look.query<T>(query, values)).rows;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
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
  const earlier = directoryStore(join(root, "earlier"));
  await exportJournal(f.workerPool, earlier, key);

  // The earlier copy. Every pool lets its idle connections go after ten seconds; a template must have none.
  const source = (await f.admin.query("select current_database() as name")).rows[0].name as string;
  const server = new Pool({ connectionString: process.env.TEST_DATABASE_URL ?? f.admin.options.connectionString, max: 1 });
  copyName = `harvest_test_copy_${randomBytes(6).toString("hex")}`;
  for (let attempt = 0; ; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    try { await server.query(`create database ${copyName} template ${source} owner ${f.migrationOwner}`); break; }
    catch (error) { if ((error as { code?: string }).code !== "55006" || attempt > 30) throw error; }
  }
  await server.end();
  restorePoint = new Date();

  // What happened afterwards.
  await eraseContact(f.db, owner, tenant, gone);
  await consent(granted, "withdrawn");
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
  await deleteMyAccount(f.db, leaver, new Date(), { confirm: "DELETE" }, null);

  const later = directoryStore(join(root, "later"));
  await exportJournal(f.workerPool, later, key);
  batches = await Promise.all((await later.list()).map(async ({ name }) => openBatch(key, name, await later.get(name))));

  const url = new URL(f.admin.options.connectionString!);
  url.pathname = `/${copyName}`;
  copy = new Pool({ connectionString: url.toString(), max: 1, options: `-c role=${f.migrationOwner}` });
  look = new Pool({ connectionString: url.toString(), max: 1 });
}, 240_000);
afterAll(async () => {
  await copy?.end();
  await look?.end();
  if (copyName) await f.admin.query(`drop database ${copyName}`);
  await f?.close();
  await rm(root, { recursive: true, force: true });
});

const onCopy = async <T>(run: (client: PoolClient) => Promise<T>) => { const client = await copy.connect(); try { return await run(client); } finally { client.release(); } };
const mark = () => onCopy((client) => markRestoredCopy(client, restorePoint));
const replay = () => onCopy((client) => replayJournal(client, batches));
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
  await expect(onCopy((client) => markRestoredCopy(client, new Date(Date.now() + 60_000)))).rejects.toThrow("RESTORE_POINT_INVALID");
});

it("does every act again, blocks nothing and leaves row security as it was", async () => {
  const before = await forced();
  await mark();
  const result = await replay();
  expect(result.blocked).toEqual({});
  expect(result.applied).toMatchObject({ contact_erased: expect.any(Number), consent_withdrawn: 1, account_deleted: 1, community_member_banned: 1 });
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
  expect(await inCopy("select name, email from users where id = $1", [leaver])).toEqual([{ name: "", email: expect.stringMatching(/^deleted-.*@deleted\.invalid$/) }]);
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
    rows: [act(900_001, "serving_ended", sourceId, tenant), act(900_002, "account_deleted", owner, null)] }];
  await mark();
  expect((await replay()).blocked).toEqual({ "serving_ended:unknown_kind": 1, "account_deleted:sole_owner": 1 });
  expect((await inCopy("select restored_to is not null as marked from restore_epoch"))).toEqual([{ marked: true }]);
});
