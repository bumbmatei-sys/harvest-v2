import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accountDeletionBlockers, deleteMyAccount } from "../../src/server/account-deletion";
import { closeMinistry, keepMinistry, ministryClosing } from "../../src/server/ministry-closing";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

// U10-10 step 1, the server's last paths: fresh sign-in, keeping without a typed name, the Google and Microsoft accounts and account deletion.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const name = "closing-server ministry";
const count = async (sql: string, values: unknown[] = []) => (await f.admin.query(`select count(*)::int as n from ${sql}`, values)).rows[0].n as number;
const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number }) => error.status ?? 500);

beforeAll(async () => {
  noNetwork();
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "closing-server");
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await f?.close(); });

const old = () => new Date(Date.now() - 16 * 60_000);

it("asks the owner for a fresh sign-in, the name to close and nothing typed to keep", async () => {
  for (const signedIn of [old(), null]) {
    await expect(closeMinistry(f.db, people.owner, people.tenant, signedIn, { name })).rejects.toMatchObject({ status: 401, details: { code: "REAUTH_REQUIRED" } });
  }
  await expect(closeMinistry(f.db, people.owner, people.tenant, new Date(), { name: "closing" })).rejects.toMatchObject({ status: 400, details: { code: "NAME_MISMATCH" } });
  expect(await status(closeMinistry(f.db, people.admin, people.tenant, new Date(), { name }))).toBe(403);
  expect(await ministryClosing(f.db, people.member, people.tenant)).toBeNull();
  await closeMinistry(f.db, people.owner, people.tenant, new Date(), { name });
  const closing = await ministryClosing(f.db, people.member, people.tenant);
  expect(Date.parse(closing!.erasedAfter) - Date.parse(closing!.closedAt)).toBe(30 * 86_400_000);
  await expect(keepMinistry(f.db, people.owner, people.tenant, old())).rejects.toMatchObject({ status: 401 });
  expect(await status(keepMinistry(f.db, people.admin, people.tenant, new Date()))).toBe(403);
  await keepMinistry(f.db, people.owner, people.tenant, new Date());
  expect(await ministryClosing(f.db, people.member, people.tenant)).toBeNull();
  expect((await f.admin.query("select action from audit_logs where tenant_id = $1 and action like 'ministry.%' order by created_at", [people.tenant])).rows.map((row) => row.action))
    .toEqual(["ministry.close", "ministry.keep"]);
});

it("lets go of the ministry's Google and Microsoft accounts and disconnects them at the provider", async () => {
  for (const [ref, platform, tenant] of [["closing-google", "google", people.tenant], ["closing-microsoft", "microsoft", people.tenant], ["other-google", "google", people.other]] as const) {
    await f.admin.query(`insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref,platform,profile_ref,notice_version,health,grants)
      values ($1,$2,$3,'files','fake',$4,$5,$4 || '-profile',1,'healthy',4)`, [tenant, randomUUID(), tenant === people.other ? people.outsider : people.owner, ref, platform]);
  }
  const disconnect = vi.fn(async () => undefined);
  await closeMinistry(f.db, people.owner, people.tenant, new Date(), { name }, new Date(), { provider: { id: "fake", disconnect } as never, credential: {} as never });
  expect(await count("office_connections where tenant_id = $1", [people.tenant])).toBe(0);
  expect(await count("office_connections where tenant_id = $1", [people.other])).toBe(1);
  expect(disconnect.mock.calls.map((call) => (call as unknown as [unknown, { ref: string }])[1].ref).sort()).toEqual(["closing-google", "closing-microsoft"]);
  expect(await count("office_releases where tenant_id = $1", [people.tenant])).toBe(0);
  // Keeping it links nothing again.
  await keepMinistry(f.db, people.owner, people.tenant, new Date());
  expect(await count("office_connections where tenant_id = $1", [people.tenant])).toBe(0);
});

it("keeps the note when the provider does not answer", async () => {
  await f.admin.query(`insert into office_connections(tenant_id,id,owner_user_id,kind,provider,external_account_ref,platform,profile_ref,notice_version,health,grants)
    values ($1,$2,$3,'files','fake','closing-later','google','closing-later-profile',1,'healthy',4)`, [people.tenant, randomUUID(), people.owner]);
  await closeMinistry(f.db, people.owner, people.tenant, new Date(), { name });
  expect(await count("office_releases where external_account_ref = 'closing-later'")).toBe(1);
  await keepMinistry(f.db, people.owner, people.tenant, new Date());
});

it("no longer holds its only owner's account once it is closing", async () => {
  expect((await accountDeletionBlockers(f.db, people.owner)).ownershipTransfers.map((item) => item.id)).toEqual([people.tenant]);
  await closeMinistry(f.db, people.owner, people.tenant, new Date(), { name });
  expect((await accountDeletionBlockers(f.db, people.owner)).ownershipTransfers).toEqual([]);
  await deleteMyAccount(f.db, people.owner, new Date(), { confirm: "DELETE" }, null);
  expect(await count("workspace_members where tenant_id = $1 and user_id = $2", [people.tenant, people.owner])).toBe(0);
  // The ministry is still closing, and stays on its way to being erased.
  expect(await count("ministry_closings where tenant_id = $1", [people.tenant])).toBe(1);
});

it("lets go of social and ad accounts too, noting each for the provider and what to link again", async () => {
  // The other ministry: the first one's owner deleted their account above.
  const owner = people.outsider, tenant = people.other, connection = randomUUID(), client = await f.admin.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [owner]);
    await client.query(`insert into social_connections(tenant_id,id,provider,platform,external_account_ref,display_name,credential_envelope,created_by)
      values ($1,$2,'fake','instagram','closing-instagram','Synthetic page','{"version":1,"keyId":"k","binding":"b","iv":"i","tag":"t","ciphertext":"c"}',$3)`, [tenant, connection, owner]);
    await client.query("commit");
  } finally { client.release(); }
  const own = (await f.admin.query("select name from workspaces where tenant_id = $1", [tenant])).rows[0].name as string;
  await closeMinistry(f.db, owner, tenant, new Date(), { name: own });
  expect((await f.admin.query("select status, health_code from social_connections where id = $1", [connection])).rows).toEqual([{ status: "revoked", health_code: "removed_by_ministry" }]);
  expect(await count("social_releases where external_account_ref = 'closing-instagram'")).toBe(1);
  const [row] = (await f.admin.query("select metadata from audit_logs where tenant_id = $1 and action = 'ministry.close_accounts' order by created_at desc limit 1", [tenant])).rows;
  expect(row.metadata.accounts).toEqual(expect.arrayContaining([{ type: "social", platform: "instagram" }, { type: "files", platform: "google" }]));
  expect(row.metadata.accounts).toHaveLength(2);
  await keepMinistry(f.db, owner, tenant, new Date());
  expect((await f.admin.query("select status from social_connections where id = $1", [connection])).rows).toEqual([{ status: "revoked" }]);
});
