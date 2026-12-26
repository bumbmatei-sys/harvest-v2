// One person's Google or Microsoft account is one account at the provider, whichever uses are on, and nothing Harvest stops using stays connected:
// turning off, leaving, removal, losing the Office right. Fake provider only; nothing is sent.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { leaveMinistry, removeMember } from "../../src/server/access";
import { deleteMyAccount } from "../../src/server/account-deletion";
import type { OfficeDeps } from "../../src/server/office-provider/connections";
import { FakeOfficeProvider } from "../../src/server/office-provider/fake-provider";
import { releaseOfficeAccounts } from "../../src/server/office-provider/release";
import { OfficeMailReview } from "../../src/server/office-provider/review";
import { runOffice } from "../../src/server/office-provider/service";
import { OfficeProviderError, type ConnectionKind } from "../../src/server/office-provider/types";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>;
const now = () => new Date("2026-12-24T12:00:00Z");
const credential = { secret: "office-one-account-secret" };
let provider: FakeOfficeProvider, deps: OfficeDeps;
let fetchSpy: ReturnType<typeof noNetwork>;
const second = "one-admin-two";

beforeAll(async () => {
  fetchSpy = noNetwork();
  f = await testDatabase();
  people = await seedPeople(f, "one");
  await f.admin.query("insert into users(id,name,email) values($1,$1,$2)", [second, `${second}@example.test`]);
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'admin')", [people.tenant, second]);
}, 90_000);
afterAll(async () => {
  try { expect(fetchSpy).not.toHaveBeenCalled(); } finally { fetchSpy?.mockRestore(); await f?.close(); }
});
const fresh = async () => {
  provider = new FakeOfficeProvider(credential.secret, now);
  deps = { now, provider, credential, review: new OfficeMailReview(now) };
  await f.admin.query("delete from office_connect_attempts"); await f.admin.query("delete from office_connections"); await f.admin.query("delete from office_releases");
};
const run = (action: string, input: object = {}, id?: string, actor = people.admin) => runOffice(f.db, actor, people.tenant, { action, input, connectionId: id }, deps);
const start = async (kind: ConnectionKind, actor = people.admin) => {
  const result = await run("startConnect", { kind, platform: "google", noticeVersion: 1 }, undefined, actor);
  if (!("attemptId" in result)) throw new Error("Expected connect attempt");
  return result.attemptId as string;
};
const connect = async (kind: ConnectionKind, actor = people.admin) => {
  const result = await run("finishConnect", { attemptId: await start(kind, actor) }, undefined, actor);
  if (!("connection" in result) || !result.connection) throw new Error(`Expected a ${kind} connection, got ${JSON.stringify(result)}`);
  return result.connection.id;
};
const refs = async () => (await f.admin.query("select distinct external_account_ref as r from office_connections")).rows.length;
const notes = async () => (await f.admin.query("select count(*)::int as n from office_releases")).rows[0].n as number;

it("holds one account for three uses of one person and two for two people", async () => {
  await fresh();
  const mail = await connect("mail");
  await connect("calendar");
  await connect("files");
  expect(provider.accountCount()).toBe(1);
  expect(await refs()).toBe(1);
  await connect("mail", second);
  expect(provider.accountCount()).toBe(2);
  // Turning one use off keeps the account; the others go on.
  expect(await run("disconnect", {}, mail)).toEqual({ state: "disconnected" });
  expect(provider.accountCount()).toBe(2);
  expect(await notes()).toBe(0);
});

it("disconnects at the provider with the last use, and keeps trying until it is confirmed", async () => {
  await fresh();
  const mail = await connect("mail"), calendar = await connect("calendar");
  await run("disconnect", {}, mail);
  const failing = vi.spyOn(provider, "disconnect").mockRejectedValue(new OfficeProviderError("TEMPORARY"));
  expect(await run("disconnect", {}, calendar)).toEqual({ state: "disconnected" });
  expect([provider.accountCount(), await notes()]).toEqual([1, 1]);
  failing.mockRestore();
  await f.admin.query("update office_releases set next_try_at=now()");
  expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
  expect([provider.accountCount(), await notes()]).toEqual([0, 0]);
});

it("treats another account chosen at the provider as a second account, not a swap", async () => {
  await fresh();
  await connect("mail");
  const attempt = await start("calendar");
  provider.chooseAnotherAccount(attempt);
  expect(await run("finishConnect", { attemptId: attempt })).toMatchObject({ state: "connected" });
  expect([provider.accountCount(), await refs()]).toEqual([2, 2]);
});

it("gives two connects at the same moment one profile", async () => {
  await fresh();
  await Promise.all([start("mail"), start("calendar")]);
  const { rows } = await f.admin.query("select distinct profile_ref from office_connect_attempts");
  expect(rows).toHaveLength(1);
});

it("releases what is finished at the provider after the person lost the right with a handoff open", async () => {
  await fresh();
  await start("mail");
  // The person loses the Office right while the handoff is still open, then finishes it at the provider.
  await f.admin.query("update workspace_members set role_id='member' where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
  expect(await notes()).toBe(1);
  await releaseOfficeAccounts(f.db, deps);
  expect([provider.accountCount(), await notes()]).toEqual([0, 0]);
  await f.admin.query("update workspace_members set role_id='admin' where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
});

it("leaves nothing connected after a role change, a removal or leaving, also when the first try fails", async () => {
  const gone = [
    ["role", () => f.admin.query("update workspace_members set role_id='member' where tenant_id=$1 and user_id=$2", [people.tenant, second])],
    ["removal", () => removeMember(f.db, people.owner, people.tenant, second)],
    ["leaving", () => leaveMinistry(f.db, second, people.tenant)],
  ] as const;
  for (const [name, go] of gone) {
    await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'admin') on conflict (tenant_id,user_id) do update set role_id='admin'", [people.tenant, second]);
    await fresh();
    await connect("mail", second);
    await connect("calendar", second);
    await go();
    expect([name, (await f.admin.query("select 1 from office_connections where owner_user_id=$1", [second])).rowCount, await notes()]).toEqual([name, 0, 1]);
    const failing = vi.spyOn(provider, "disconnect").mockRejectedValueOnce(new OfficeProviderError("RATE_LIMITED"));
    expect(await releaseOfficeAccounts(f.db, deps)).toBe(0);
    await f.admin.query("update office_releases set next_try_at=now()");
    expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
    expect([name, provider.accountCount(), await notes()]).toEqual([name, 0, 0]);
    failing.mockRestore();
  }
});

it("settles an open handoff the provider has forgotten, and learns the account of one that was finished without asking about it", async () => {
  await f.admin.query("update workspace_members set role_id='admin' where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
  await fresh();
  const note = (handoff: string) => f.admin.query(`insert into office_releases(tenant_id,owner_user_id,provider,platform,profile_ref,kind,handoff_ref,expires_at)
    values($1,$2,'fake','google','profile','mail',$3,$4)`, [people.tenant, people.admin, handoff, new Date(now().getTime() - 3 * 86_400_000)]);
  await note("forgotten");
  expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
  expect(await notes()).toBe(0);
  await start("mail");
  await f.admin.query("delete from office_connect_attempts");
  const health = vi.spyOn(provider, "health").mockRejectedValue(new OfficeProviderError("UNAVAILABLE"));
  expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
  expect([provider.accountCount(), await notes()]).toEqual([0, 0]);
  health.mockRestore();
});

it("leaves no release note of a deleted account's connections behind", async () => {
  const gone = "one-leaver";
  await f.admin.query("insert into users(id,name,email) values($1,$1,$2)", [gone, `${gone}@example.test`]);
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'admin')", [people.tenant, gone]);
  await fresh();
  await connect("mail", gone);
  await connect("calendar", gone);
  await start("files", gone);
  await deleteMyAccount(f.db, gone, now(), { confirm: "DELETE" }, null, now(), { provider, credential });
  expect((await f.admin.query("select 1 from office_releases where external_account_ref is not null")).rowCount).toBe(0);
  expect(provider.accountCount()).toBe(0);
});

it("never disconnects an account a live connection uses", async () => {
  await fresh();
  await connect("mail");
  await f.admin.query(`insert into office_releases(tenant_id,owner_user_id,provider,platform,profile_ref,kind,external_account_ref)
    select tenant_id,owner_user_id,provider,platform,profile_ref,kind,external_account_ref from office_connections`);
  expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
  expect([provider.accountCount(), await notes()]).toEqual([1, 0]);
});

it("follows the Office right itself: an area grant keeps the account, losing the grant releases it", async () => {
  await f.admin.query("update workspace_members set role_id='admin' where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
  await fresh();
  await connect("mail");
  await f.admin.query("begin");
  await f.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values($1,$2,'office','manage',$2)", [people.tenant, people.admin]);
  await f.admin.query("update workspace_members set role_id='collaborator' where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
  await f.admin.query("commit");
  expect((await f.admin.query("select 1 from office_connections")).rowCount).toBe(1);
  await f.admin.query("delete from workspace_member_access where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
  expect([(await f.admin.query("select 1 from office_connections")).rowCount, await notes()]).toEqual([0, 1]);
  await releaseOfficeAccounts(f.db, deps);
  expect(provider.accountCount()).toBe(0);
});

it("keeps the release notes from the application role", async () => {
  const denied = await f.db.execute(sql`select * from office_releases`).then(() => null, (error: { cause?: { code?: string } }) => error.cause?.code);
  expect(denied).toBe("42501");
});

it("deletes the account when the provider does not answer, and keeps the note so the disconnect is tried again", async () => {
  const gone = "one-unreached";
  await f.admin.query("insert into users(id,name,email) values($1,$1,$2)", [gone, `${gone}@example.test`]);
  await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'admin')", [people.tenant, gone]);
  await fresh();
  await connect("mail", gone);
  const failing = vi.spyOn(provider, "disconnect").mockRejectedValueOnce(new OfficeProviderError("TEMPORARY"));
  await expect(deleteMyAccount(f.db, gone, now(), { confirm: "DELETE" }, null, now(), { provider, credential })).resolves.toMatchObject({ reference: expect.any(String) });
  expect([provider.accountCount(), await notes()]).toEqual([1, 1]);
  await f.admin.query("update office_releases set next_try_at=now()");
  expect(await releaseOfficeAccounts(f.db, deps)).toBe(1);
  expect([provider.accountCount(), await notes()]).toEqual([0, 0]);
  failing.mockRestore();
});
