// U01-01: sign-in, session recovery, ministry switching, last-owner protection, permissions, sealed contact details, consent, deletion, rights
// requests and retention, walked through the real routes with real sessions and checked in the database. Run with `npm run rehearse:u01`.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
import { storageMock } from "../storage-mock";
import { S3Storage } from "../../src/server/storage/s3";
import { mayContact } from "../../src/server/consent-gate";
import { runRetentionRules } from "../../src/server/retention-jobs";
import { runRetention } from "../../src/server/connect-retention";
import { createWorkspace } from "../../src/server/workspaces";
import { fileDownload } from "../../src/server/files/service";
import { withTenant } from "../../src/server/tenancy";
import { email, people, seedWorld, sentinel, type World } from "./world";
import { databaseText, snapshot } from "./inspect";

const mail = vi.hoisted(() => ({ sendSignInCode: vi.fn() }));
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/email", () => ({ sendSignInCode: mail.sendSignInCode }));
vi.mock("@/db/client", async (original) => ({ ...await original<typeof import("@/db/client")>(), getDb: () => state.db }));

const origin = "https://u01.example.test";
let f: Awaited<ReturnType<typeof testDatabase>>;
let storageServer: Awaited<ReturnType<typeof storageMock>>;
let appPool: Pool, world: World;
let ip = 0;

type Cookie = string;
async function authPost(path: string, body: unknown, cookie?: Cookie) {
  const { POST } = await import("@/app/api/auth/[...all]/route");
  const headers: Record<string, string> = { origin, "content-type": "application/json", "x-forwarded-for": `198.51.100.${(ip = (ip + 1) % 250) + 1}` };
  if (cookie) headers.cookie = cookie;
  return POST(new Request(`${origin}/api/auth/${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
}

async function signIn(user: string): Promise<Cookie> {
  // The one-code-a-minute issuance cap is real; a rehearsal signs in the same account again, so clear its own cooldown row first.
  await f.admin.query("delete from otp_cooldowns where email = $1", [email(user)]);
  expect((await authPost("email-otp/send-verification-otp", { email: email(user), type: "sign-in" })).status).toBe(200);
  const otp = mail.sendSignInCode.mock.lastCall?.[1];
  const response = await authPost("sign-in/email-otp", { email: email(user), otp });
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Secure-better-auth.session_token="));
  if (!cookie) throw new Error("U01_NO_SESSION_COOKIE");
  return cookie.split(";")[0];
}

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
function call(handler: unknown, method: string, path: string, cookie: Cookie | undefined, params: Record<string, string>, body?: unknown) {
  const headers = new Headers({ origin, "content-type": "application/json", "idempotency-key": crypto.randomUUID() });
  if (cookie) headers.set("cookie", cookie);
  return (handler as Handler)(new NextRequest(`${origin}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    { params: Promise.resolve(params) });
}

const routes = async () => ({
  contacts: await import("@/app/api/workspaces/[tenantId]/contacts/route"),
  contact: await import("@/app/api/workspaces/[tenantId]/contacts/[contactId]/route"),
  erase: await import("@/app/api/workspaces/[tenantId]/contacts/[contactId]/erase/route"),
  leave: await import("@/app/api/workspaces/[tenantId]/leave/route"),
  members: await import("@/app/api/workspaces/[tenantId]/members/route"),
  member: await import("@/app/api/workspaces/[tenantId]/members/[userId]/route"),
  accountDelete: await import("@/app/api/account/delete/route"),
  rights: await import("@/app/api/workspaces/[tenantId]/rights-requests/route"),
  rightsExport: await import("@/app/api/workspaces/[tenantId]/rights-requests/[requestId]/export/route"),
});
let r: Awaited<ReturnType<typeof routes>>;

const listContacts = (cookie: Cookie | undefined, tenant: string, q = "") => call(r.contacts.GET, "GET", `/api/workspaces/${tenant}/contacts${q && `?q=${q}`}`, cookie, { tenantId: tenant });
const getContact = (cookie: Cookie, tenant: string, contact: string) => call(r.contact.GET, "GET", `/api/workspaces/${tenant}/contacts/${contact}`, cookie, { tenantId: tenant, contactId: contact });
const leave = (cookie: Cookie, tenant: string) => call(r.leave.POST, "POST", `/api/workspaces/${tenant}/leave`, cookie, { tenantId: tenant }, {});
const setRole = (cookie: Cookie, tenant: string, user: string, role: string) => call(r.members.PUT, "PUT", `/api/workspaces/${tenant}/members`, cookie, { tenantId: tenant }, { email: email(user), role });
const count = async (query: string, values: unknown[] = []) => Number((await f.admin.query(query, values)).rows[0].n);
const owners = (tenant: string) => count("select count(*) n from workspace_members where tenant_id = $1 and role_id = 'owner'", [tenant]);

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-u01-rehearsal-sign-in-secret-only");
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("VERCEL_ENV", undefined);
  f = await testDatabase({ migrationOwner: true });
  storageServer = await storageMock();
  // A small pool so two requests really run at once: the shared fixture pool has one connection.
  appPool = new Pool({ connectionString: f.appURL, max: 5 });
  state.db = drizzle(appPool, { schema });
  world = await seedWorld(state.db as typeof f.db, f.admin, new S3Storage(storageServer.config));
  r = await routes();
});
afterAll(async () => { vi.unstubAllEnvs(); await storageServer?.close(); await appPool?.end(); await f?.close(); });

describe("sign-in and session recovery", () => {
  it("rejects an expired session, lets the person sign in again, and ends every session on revoke", async () => {
    const cookie = await signIn(people.member);
    expect((await listContacts(cookie, world.a.tenantId)).status).toBe(200);
    await f.admin.query("update sessions set expires_at = now() - interval '1 minute' where user_id = $1", [people.member]);
    expect((await listContacts(cookie, world.a.tenantId)).status).toBe(401);
    const again = await signIn(people.member), second = await signIn(people.member);
    expect((await listContacts(again, world.a.tenantId)).status).toBe(200);
    expect((await authPost("revoke-sessions", {}, again)).status).toBe(200);
    expect((await listContacts(again, world.a.tenantId)).status).toBe(401);
    expect((await listContacts(second, world.a.tenantId)).status).toBe(401);
    expect(await count("select count(*) n from sessions where user_id = $1", [people.member])).toBe(0);
    expect((await listContacts(undefined, world.a.tenantId)).status).toBe(401);
  });

  it("locks a code after five wrong guesses", async () => {
    await f.admin.query("delete from otp_cooldowns where email = $1", [email(people.viewer)]);
    await authPost("email-otp/send-verification-otp", { email: email(people.viewer), type: "sign-in" });
    const real = mail.sendSignInCode.mock.lastCall?.[1] as string;
    const wrong = real === "000000" ? "111111" : "000000";
    for (let guess = 0; guess < 5; guess++) expect((await authPost("sign-in/email-otp", { email: email(people.viewer), otp: wrong })).status).not.toBe(200);
    expect((await authPost("sign-in/email-otp", { email: email(people.viewer), otp: real })).status).not.toBe(200);
  });
});

describe("ministry switching and cross-ministry isolation", () => {
  it("shows each ministry only its own people to someone in both, and hides the other's ids", async () => {
    const cookie = await signIn(people.both);
    const found = async (tenant: string) => { const body = await (await listContacts(cookie, tenant, "Synthetic")).json(); return JSON.stringify(body.rows.map((row: { name: string }) => row.name)); };
    const a = await found(world.a.tenantId), b = await found(world.b.tenantId);
    expect(a).toContain("Synthetic A person");
    expect(b).toContain("Synthetic B person");
    expect(a).not.toContain("Synthetic B person");
    expect(b).not.toContain("Synthetic A person");
    const foreign = (await f.admin.query("select id from contacts where tenant_id = $1 and erased_at is null limit 1", [world.b.tenantId])).rows[0].id;
    expect((await getContact(cookie, world.a.tenantId, foreign)).status).toBe(404);
    const owner = await signIn(people.owner);
    for (const probe of [getContact(owner, world.a.tenantId, foreign), getContact(owner, world.b.tenantId, foreign), listContacts(owner, world.b.tenantId)]) {
      expect([403, 404]).toContain((await probe).status);
    }
  });

  it("forces row-level security on every table with a ministry column", async () => {
    const { rows } = await f.admin.query(`select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
      where c.relkind = 'r' and not (c.relrowsecurity and c.relforcerowsecurity) order by 1`);
    expect(rows.map((row) => row.t)).toEqual([]);
  });

  it("returns no other-ministry row, in either direction, in any table where the other ministry has rows", async () => {
    const { rows: tables } = await f.admin.query(`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped where c.relkind = 'r' order by 1`);
    const client = await appPool.connect();
    const leaks: string[] = [], tested = new Set<string>(), testedBothWays = new Set<string>();
    const directions = [
      { actor: people.owner, own: world.a.tenantId, other: world.b.tenantId, label: "A reading B" },
      { actor: people.otherOwner, own: world.b.tenantId, other: world.a.tenantId, label: "B reading A" },
    ];
    try {
      for (const { t } of tables as { t: string }[]) {
        let ways = 0;
        for (const { actor, own, other, label } of directions) {
          // A direction proves something only where the other ministry actually has rows to leak.
          if (await count(`select count(*) n from public.${t} where tenant_id = $1`, [other]) === 0) continue;
          ways++;
          for (const statement of [`select count(*)::int as n from public.${t} where tenant_id = $1`,
            `update public.${t} set tenant_id = tenant_id where tenant_id = $1`, `delete from public.${t} where tenant_id = $1`]) {
            await client.query("begin");
            try {
              await client.query("select set_config('app.user_id', $1, true), set_config('app.tenant_id', $2, true)", [actor, own]);
              const result = await client.query(statement, [other]);
              const reached = statement.startsWith("select") ? result.rows[0].n as number : result.rowCount ?? 0;
              if (reached > 0) leaks.push(`${label}: ${statement.split(" ")[0]} ${t} (${reached})`);
            } catch (error) {
              // Refused outright (no grant, or a guard trigger). A read may only be refused for want of a grant.
              if (statement.startsWith("select") && (error as { code?: string }).code !== "42501") throw error;
            } finally { await client.query("rollback"); }
          }
        }
        if (ways > 0) tested.add(t);
        if (ways === 2) testedBothWays.add(t);
      }
    } finally { client.release(); }
    const untested = (tables as { t: string }[]).map((row) => row.t).filter((t) => !tested.has(t));
    console.info(`u01 rls: ${tables.length} tables with a ministry column; ${tested.size} tested with real rows (${testedBothWays.size} both ways); ${untested.length} untested`);
    console.info(`u01 rls untested: ${untested.join(" ")}`);
    expect(leaks).toEqual([]);
    expect(tested.size).toBeGreaterThanOrEqual(30);
  });
});

describe("private records and files", () => {
  it("shows one person's notes, prayers and reminders to nobody else, the ministry owner included", async () => {
    const client = await appPool.connect();
    try {
      for (const table of ["personal_notes", "personal_prayers", "personal_reminders"]) {
        for (const [user, expected] of [[people.member, 1], [people.owner, 0], [people.otherOwner, 0]] as const) {
          await client.query("begin");
          await client.query("select set_config('app.user_id', $1, true)", [user]);
          const { rows: [row] } = await client.query(`select count(*)::int n from ${table} where user_id = $1`, [people.member]);
          await client.query("rollback");
          expect(row.n, `${table} as ${user}`).toBe(expected);
        }
      }
    } finally { client.release(); }
  });

  it("refuses another ministry's owner and an outsider the files", async () => {
    const storage = new S3Storage(storageServer.config);
    for (const user of [people.otherOwner, people.outsider]) {
      await expect(fileDownload(state.db as typeof f.db, storage, user, world.a.tenantId, world.files[0].id)).rejects.toMatchObject({ status: 403 });
    }
    await expect(fileDownload(state.db as typeof f.db, storage, people.otherOwner, world.b.tenantId, world.files[0].id)).rejects.toMatchObject({ status: 404 });
    await expect(fileDownload(state.db as typeof f.db, storage, people.owner, world.a.tenantId, world.files[0].id)).resolves.toBeTruthy();
  });
});

describe("permission changes while signed in", () => {
  it("applies a new role and a removal on the very next request", async () => {
    const admin = await signIn(people.admin), viewer = await signIn(people.viewer);
    expect((await listContacts(viewer, world.a.tenantId)).status).toBe(403);
    expect((await setRole(admin, world.a.tenantId, people.viewer, "member")).status).toBe(200);
    expect((await listContacts(viewer, world.a.tenantId)).status).toBe(200);
    expect((await setRole(admin, world.a.tenantId, people.viewer, "viewer")).status).toBe(200);
    expect((await listContacts(viewer, world.a.tenantId)).status).toBe(403);
    const leaver = await signIn(people.leaver);
    expect((await listContacts(leaver, world.a.tenantId)).status).toBe(200);
    expect((await call(r.member.DELETE, "DELETE", `/api/workspaces/${world.a.tenantId}/members/${people.leaver}`, admin, { tenantId: world.a.tenantId, userId: people.leaver })).status).toBe(200);
    expect([403, 404]).toContain((await listContacts(leaver, world.a.tenantId)).status);
  });
});

describe("last-owner protection", () => {
  it("refuses the only owner leaving or deleting their account", async () => {
    const owner = await signIn(people.otherOwner);
    expect((await leave(owner, world.b.tenantId)).status).toBe(409);
    expect((await call(r.accountDelete.POST, "POST", "/api/account/delete", owner, {}, { confirm: "DELETE" })).status).toBe(409);
    expect(await owners(world.b.tenantId)).toBe(1);
  });

  async function twoOwners(round: number) {
    const [x, y] = [`u01-pair-${round}-x`, `u01-pair-${round}-y`];
    await f.admin.query("insert into users(id,name,email,email_verified,created_at,updated_at) values ($1,$1,$3,true,now(),now()), ($2,$2,$4,true,now(),now())", [x, y, email(x), email(y)]);
    const tenant = (await createWorkspace(state.db as typeof f.db, x, `U01 Pair ${round}`, "church", "UTC")).tenantId;
    await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'owner')", [tenant, y]);
    return { tenant, x, y, cx: await signIn(x), cy: await signIn(y) };
  }

  it("keeps an owner when two owners leave, demote each other, or delete their accounts at once", async () => {
    const outcomes: string[] = [];
    for (let round = 0; round < 6; round++) {
      const pair = await twoOwners(round);
      const kind = (["leave", "demote", "delete"] as const)[round % 3];
      const requests = kind === "leave" ? [leave(pair.cx, pair.tenant), leave(pair.cy, pair.tenant)]
        : kind === "demote" ? [setRole(pair.cx, pair.tenant, pair.y, "member"), setRole(pair.cy, pair.tenant, pair.x, "member")]
          : [pair.cx, pair.cy].map((cookie) => call(r.accountDelete.POST, "POST", "/api/account/delete", cookie, {}, { confirm: "DELETE" }));
      const statuses = (await Promise.all(requests)).map((response) => response.status);
      outcomes.push(`${kind}:${statuses.sort().join("/")}`);
      // Exactly one goes through; the other is refused (403: no longer a member or an owner; 409: last owner), never a server error.
      expect(statuses[0], `${kind} ${statuses}`).toBe(200);
      expect([403, 404, 409], `${kind} ${statuses}`).toContain(statuses[1]);
      expect(await owners(pair.tenant), `${kind} ${statuses}`).toBe(1);
    }
    console.info(`u01 concurrent owners: ${outcomes.join(", ")}`);
    expect(await count("select count(*) n from workspaces w where not exists (select 1 from workspace_members m where m.tenant_id = w.tenant_id and m.role_id = 'owner')")).toBe(0);
  });
});

describe("sealed contact details and consent", () => {
  it("stores no readable email or phone anywhere, while authorized staff read them back", async () => {
    const text = await databaseText(f.admin, [sentinel.email, sentinel.phone, sentinel.phone.slice(1)]);
    expect(text).toEqual([]);
    const owner = await signIn(people.owner);
    expect(JSON.stringify(await (await getContact(owner, world.a.tenantId, world.sentinelContact)).json())).toContain(sentinel.email);
    const { rows } = await f.admin.query("select value_envelope from contact_identifiers where contact_id = $1", [world.sentinelContact]);
    expect(rows.length).toBe(2);
    for (const row of rows) expect(row.value_envelope.purpose).toBe("crm-identifier");
  });

  it("blocks sending to a withdrawn person and allows a granted one", async () => {
    const as = (contactId: string) => withTenant(state.db as typeof f.db, people.owner, world.a.tenantId, "contacts:write", (tx, tenantId) => mayContact(tx, tenantId, contactId, "newsletter", "email"));
    expect(await as(world.grantedContact)).toMatchObject({ allowed: true });
    expect(await as(world.withdrawnContact)).toMatchObject({ allowed: false, reason: "consent_withdrawn" });
  });
});

describe("rights request and erasure", () => {
  it("records the request, then erases the person completely, also when the first try fails halfway", async () => {
    const owner = await signIn(people.owner);
    const list = await (await call(r.rights.GET, "GET", `/api/workspaces/${world.a.tenantId}/rights-requests`, owner, { tenantId: world.a.tenantId })).json();
    expect(JSON.stringify(list)).toContain(world.rightsRequest);
    const update = (body: object) => call(r.rights.PATCH, "PATCH", `/api/workspaces/${world.a.tenantId}/rights-requests`, owner, { tenantId: world.a.tenantId }, body);
    // Fulfilment is refused until the person's identity is verified; then the one-person export is produced and the request closed.
    expect((await update({ id: world.rightsRequest, version: 1, verification: "pending", outcome: "fulfilled" })).status).toBe(400);
    expect((await update({ id: world.rightsRequest, version: 1, verification: "verified", outcome: null })).status).toBe(200);
    const exported = await call(r.rightsExport.POST, "POST", `/api/workspaces/${world.a.tenantId}/rights-requests/${world.rightsRequest}/export`, owner,
      { tenantId: world.a.tenantId, requestId: world.rightsRequest });
    expect(exported.status).toBe(200);
    expect(await exported.text()).toContain(sentinel.email);
    expect((await update({ id: world.rightsRequest, version: 2, verification: "verified", outcome: "fulfilled" })).status).toBe(200);
    expect(await count("select count(*) n from crm_rights_requests where id = $1 and outcome = 'fulfilled' and verification = 'verified'", [world.rightsRequest])).toBe(1);
    const erase = () => call(r.erase.POST, "POST", `/api/workspaces/${world.a.tenantId}/contacts/${world.sentinelContact}/erase`, owner,
      { tenantId: world.a.tenantId, contactId: world.sentinelContact }, { confirm: "erase" });
    const before = await snapshot(f.admin);
    // Halfway: the audit write that erasure makes fails.
    await f.admin.query("create function u01_break() returns trigger language plpgsql as $$ begin raise exception 'u01 injected failure'; end $$");
    await f.admin.query("create trigger u01_break before insert on audit_logs for each row when (new.action = 'contact.erase') execute function u01_break()");
    let failed: Response;
    try { failed = await erase(); } finally { await f.admin.query("drop trigger u01_break on audit_logs"); }
    expect(failed.status).toBeGreaterThanOrEqual(400);
    const after = await snapshot(f.admin);
    for (const table of ["contacts", "contact_identifiers", "contact_consents"]) expect(after[table], table).toEqual(before[table]);
    await f.admin.query("drop function u01_break()");

    const done = await erase();
    expect(done.status).toBe(200);
    expect(await databaseText(f.admin, [sentinel.name, "Zephyrine", "Quillfeather", sentinel.email, sentinel.phone.slice(1)])).toEqual([]);
    expect(await count("select count(*) n from contact_identifiers where contact_id = $1", [world.sentinelContact])).toBe(0);
    // Erasure re-keys the person: the old id is gone and one nameless tombstone takes its place.
    for (const table of ["contacts", "contact_consents"]) {
      expect(await count(`select count(*) n from ${table} where ${table === "contacts" ? "id" : "contact_id"} = $1`, [world.sentinelContact]), table).toBe(0);
    }
    expect(await count("select count(*) n from contacts where tenant_id = $1 and erased_at is not null and name = 'Erased contact'", [world.a.tenantId])).toBe(1);
    expect((await getContact(owner, world.a.tenantId, world.sentinelContact)).status).toBe(404);
    expect((await erase()).status).toBe(404);
  });
});

describe("account deletion", () => {
  it("changes nothing when it fails halfway, then removes the person and their private data", async () => {
    const cookie = await signIn(people.deleter);
    const before = await snapshot(f.admin);
    await f.admin.query("create function u01_break() returns trigger language plpgsql as $$ begin raise exception 'u01 injected failure'; end $$");
    await f.admin.query("create trigger u01_break before insert on account_deletions for each row execute function u01_break()");
    const remove = () => call(r.accountDelete.POST, "POST", "/api/account/delete", cookie, {}, { confirm: "DELETE" });
    let failed: Response;
    try { failed = await remove(); } finally { await f.admin.query("drop trigger u01_break on account_deletions"); }
    await f.admin.query("drop function u01_break()");
    expect(failed.status).toBeGreaterThanOrEqual(500);
    const after = await snapshot(f.admin);
    for (const table of ["users", "workspace_members", "personal_notes", "sessions", "accounts"]) expect(after[table], table).toEqual(before[table]);
    expect((await remove()).status).toBe(200);
    for (const table of ["workspace_members", "personal_notes", "sessions", "accounts"]) {
      expect(await count(`select count(*) n from ${table} where user_id = $1`, [people.deleter]), table).toBe(0);
    }
    expect(await databaseText(f.admin, [email(people.deleter), "Deleted with account"])).toEqual([]);
    expect((await listContacts(cookie, world.a.tenantId)).status).toBe(401);
  });
});

// Each run records itself; everything else must be identical after the second run.
const runLogs = /(_runs|_status)$/;

describe("retention", () => {
  it("purges what is due once, and a second run changes nothing", async () => {
    await f.admin.query("insert into audit_logs(actor_id,action,created_at) values ($1,'u01.old',now()-interval '13 months'), ($1,'u01.recent',now()-interval '11 months')", [people.owner]);
    // Inserted with old dates and no source event, so nothing counts as activity in the last 24 months.
    await f.admin.query("insert into contacts(tenant_id, name, created_at, updated_at) values ($1, 'Synthetic dormant person', now() - interval '30 months', now() - interval '30 months')", [world.a.tenantId]);
    const worker = new Pool({ connectionString: f.workerURL, max: 1 });
    try {
      const first = await runRetentionRules(worker);
      await runRetention(worker);
      expect(first.filter((run) => run.errorCode)).toEqual([]);
      expect(await count("select count(*) n from audit_logs where action = 'u01.old'")).toBe(0);
      expect(await count("select count(*) n from audit_logs where action = 'u01.recent'")).toBe(1);
      // The dormant person is flagged for review, never deleted.
      expect(await count("select count(*) n from retention_contact_reviews v join contacts c on c.tenant_id = v.tenant_id and c.id = v.contact_id where c.name = 'Synthetic dormant person' and v.review_due")).toBe(1);
      const settled = await snapshot(f.admin);
      const second = await runRetentionRules(worker);
      expect((await runRetention(worker))).toMatchObject({ erased: 0, deleted: 0, failed: 0 });
      expect(second.filter((run) => run.errorCode)).toEqual([]);
      expect(second.reduce((total, run) => total + run.deleted + run.anonymised + run.flagged, 0)).toBe(0);
      const again = await snapshot(f.admin);
      expect(Object.keys(settled).filter((table) => settled[table] !== again[table] && !runLogs.test(table))).toEqual([]);
    } finally { await worker.end(); }
  });
});
