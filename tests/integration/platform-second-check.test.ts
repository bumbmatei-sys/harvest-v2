import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { withUser } from "../../src/server/tenancy";
import { staffSession } from "../../src/server/platform/staff-session";
import { secondCheckAction, secondCheckState, type StaffIdentity } from "../../src/server/platform/second-check";
import { matchingStep, openSecret, recoveryHashes, sealSecret } from "../../src/server/platform/staff-crypto";
import { createOTP } from "@better-auth/utils/otp";

const people = ["sc-owner", "sc-admin", "sc-helper", "sc-nobody"];
let f: Awaited<ReturnType<typeof testDatabase>>;
const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const session = async (user: string, id: string, minutesOld = 0) => {
  await q("insert into sessions(id, token, user_id, expires_at, created_at, updated_at) values ($1, $1, $2, now() + interval '1 day', now() - make_interval(mins => $3), now())", [id, user, minutesOld]);
  return id;
};
/** Runs one statement as the person, in their session, as the application role. */
const run = <T = Record<string, unknown>>(user: string, id: string, query: ReturnType<typeof sql>) =>
  staffSession.run(id, () => withUser(f.db, user, async tx => (await tx.execute(query)).rows[0] as T));
const hashes = Array.from({ length: 10 }, (_, i) => `hash-${i}`);
const codes = sql.raw(`array[${hashes.map(h => `'${h}'`).join(",")}]`);
const enrol = (user: string, id: string, step = 10) =>
  run(user, id, sql`select public.platform_check_enrol('authenticator', null, null, null, null, 'sealed', ${step}, ${codes}, null) as r`);
const passed = async (user: string, id: string, need: string, fresh: boolean) =>
  (await run<{ r: boolean }>(user, id, sql`select public.platform_staff_passed(${need}, ${fresh}) as r`)).r;
const age = (id: string, minutes: number) => q("select set_config('app.platform_staff','on',false)").then(() =>
  q("update platform_second_checks set checked_at = now() - make_interval(mins => $2) where session_id = $1", [id, minutes]));
const refused = (message: string) => expect.objectContaining({ cause: expect.objectContaining({ message }) });

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(people.map(id => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  for (const role of ["owner", "admin", "helper"]) await q("select public.platform_staff_grant($1, $2, 'ops')", [`sc-${role}`, role]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("every staff function asks for the second check", async () => {
  // The ops functions (no application grant), the role lookups and the second check itself are the only others.
  // The Help staff functions reach the gate through their scope helpers, which are listed here by name.
  const own = ["help_staff_open_scope", "help_staff_list_scope", "platform_staff_reset", "platform_owners_lock", "platform_keep_an_owner", "platform_reset_member", "platform_team_accept", "platform_staff_grant", "platform_staff_revoke", "platform_staff_role", "platform_staff_me", "platform_staff_log", "platform_staff_forget"];
  const { rows } = await q(`select p.proname, p.prosrc, has_function_privilege('harvest_app', p.oid, 'execute') app from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and (p.proname like 'platform\\_%' or p.proname like 'help\\_staff\\_%')`);
  const missing = rows.filter(r => !own.includes(r.proname) && !/^platform_(check|challenge|session)/.test(r.proname) && !/(platform_staff_(require|passed)|help_staff_(open|list)_scope)\(/.test(r.prosrc) && !["platform_staff_require", "platform_staff_passed"].includes(r.proname));
  expect(missing.map(r => r.proname)).toEqual([]);
  for (const helper of ["help_staff_open_scope", "help_staff_list_scope"]) expect(rows.find(r => r.proname === helper)?.prosrc).toContain("platform_staff_require(");
  expect(rows.length).toBeGreaterThan(30);
  expect(rows.filter(r => ["platform_staff_grant", "platform_staff_revoke", "platform_check_mark", "platform_check_may_change", "platform_check_actor", "platform_staff_require"].includes(r.proname)).map(r => r.app)).toEqual(Array(6).fill(false));
});

it("opens nothing without a second check for this very session", async () => {
  const one = await session("sc-admin", "s-admin-1"), two = await session("sc-admin", "s-admin-2");
  const queue = sql`select public.platform_discover_queue('pending', 5) as r`;
  await expect(run("sc-admin", one, queue)).rejects.toThrow(refused("second check required"));
  await expect(withUser(f.db, "sc-admin", tx => tx.execute(queue))).rejects.toThrow(refused("second check required"));
  expect((await enrol("sc-admin", one)) as unknown).toEqual({ r: true });
  await expect(run("sc-admin", one, queue)).resolves.toBeTruthy();
  await expect(run("sc-admin", two, queue)).rejects.toThrow(refused("second check required"));
  // Someone else's session is nobody's proof.
  await expect(run("sc-helper", one, queue)).rejects.toThrow(refused("second check required"));
  await q("update sessions set expires_at = now() - interval '1 minute' where id = $1", [one]);
  expect(await passed("sc-admin", one, "answer", false)).toBe(false);
  await q("update sessions set expires_at = now() + interval '1 day' where id = $1", [one]);
});

it("counts 12 hours for lists and 15 minutes for everything else, by role", async () => {
  expect([await passed("sc-admin", "s-admin-1", "answer", false), await passed("sc-admin", "s-admin-1", "publish", true), await passed("sc-admin", "s-admin-1", "team", true)]).toEqual([true, true, false]);
  await age("s-admin-1", 20);
  expect([await passed("sc-admin", "s-admin-1", "answer", false), await passed("sc-admin", "s-admin-1", "answer", true)]).toEqual([true, false]);
  await expect(run("sc-admin", "s-admin-1", sql`select public.platform_discover_reports(5) as r`)).rejects.toThrow(refused("second check required"));
  await age("s-admin-1", 721);
  expect(await passed("sc-admin", "s-admin-1", "answer", false)).toBe(false);
  await enrol("sc-helper", await session("sc-helper", "s-helper"));
  expect([await passed("sc-helper", "s-helper", "answer", true), await passed("sc-helper", "s-helper", "publish", true)]).toEqual([true, false]);
  await expect(run("sc-helper", "s-helper", sql`select public.platform_discover_standing(gen_random_uuid(), true, 'x') as r`)).rejects.toThrow(refused("not staff"));
});

it("sets up only with a sign-in from the last 15 minutes, and changes only with a fresh check too", async () => {
  const stale = await session("sc-owner", "s-owner-old", 20), fresh = await session("sc-owner", "s-owner");
  await expect(enrol("sc-owner", stale)).rejects.toThrow(refused("second check required"));
  await expect(run("sc-owner", fresh, sql`select public.platform_check_enrol('authenticator', null, null, null, null, 'sealed', 1, array['a'], null) as r`)).rejects.toThrow(refused("ten recovery codes are required"));
  await enrol("sc-owner", fresh);
  // A second sign-in is not enough to add a device: the new session has passed nothing.
  const other = await session("sc-owner", "s-owner-2");
  const passkey = (id: string) => sql`select public.platform_check_enrol('passkey', ${id}, 'key', 0, '[]'::jsonb, null, null, null, null) as r`;
  await expect(run("sc-owner", other, passkey("cred-1"))).rejects.toThrow(refused("second check required"));
  await run("sc-owner", fresh, passkey("cred-1"));
  // Removing one leaves the last.
  const remove = (method: string, id: string | null) => run<{ r: boolean }>("sc-owner", fresh, sql`select public.platform_check_remove(${method}, ${id}) as r`);
  expect((await remove("authenticator", null)).r).toBe(true);
  expect((await remove("passkey", "cred-1")).r).toBe(false);
});

it("uses each proof once", async () => {
  const id = await session("sc-owner", "s-use"), pass = (method: string, step: number | null, code: string | null, user = "sc-owner", on = id) =>
    run<{ r: boolean }>(user, on, sql`select public.platform_check_pass(${method}, ${method === "passkey" ? "cred-1" : null}, ${step}, ${step}, ${code}) as r`);
  expect((await pass("recovery", null, "hash-0")).r).toBe(true);
  expect((await pass("recovery", null, "hash-0")).r).toBe(false);
  expect((await pass("passkey", 5, null)).r).toBe(true);
  expect((await pass("passkey", 5, null)).r).toBe(false);
  await enrol("sc-owner", "s-owner", 100).catch(() => {});
  expect((await pass("authenticator", 100, null)).r).toBe(false);
  expect((await pass("authenticator", 101, null)).r).toBe(true);
  expect((await pass("authenticator", 101, null)).r).toBe(false);
  // A recovery code needs a sign-in from the last 15 minutes.
  const late = await session("sc-owner", "s-late", 20);
  expect((await pass("recovery", null, "hash-1", "sc-owner", late)).r).toBe(false);
  await run("sc-owner", id, sql`select public.platform_challenge_put('check', 'abc') as r`);
  expect((await run<{ r: string | null }>("sc-owner", id, sql`select public.platform_challenge_take('check') as r`)).r).toBe("abc");
  expect((await run<{ r: string | null }>("sc-owner", id, sql`select public.platform_challenge_take('check') as r`)).r).toBeNull();
});

it("counts every try and makes the fifth wrong one in a row wait, longer each time", async () => {
  const id = await session("sc-helper", "s-try");
  const reserve = async () => (await run<{ r: boolean }>("sc-helper", id, sql`select public.platform_check_reserve() as r`)).r;
  const wait = async () => (await q("select extract(epoch from locked_until - now())/60 m from platform_check_attempts where user_id='sc-helper'")).rows[0].m as number;
  await q("select set_config('app.platform_staff','on',false)");
  const tries = await Promise.all(Array.from({ length: 8 }, reserve));
  expect(tries.filter(Boolean)).toHaveLength(5);
  expect(Math.round(await wait())).toBe(15);
  await q("update platform_check_attempts set locked_until = now() - interval '1 second' where user_id='sc-helper'");
  for (let i = 0; i < 5; i++) expect(await reserve()).toBe(true);
  expect(Math.round(await wait())).toBe(30);
});

it("ends what was passed when the role changes, and everything when the person is removed", async () => {
  const count = async (table: string, user: string) => { await q("select set_config('app.platform_staff','on',false)"); return (await q(`select count(*)::int n from ${table} where user_id=$1`, [user])).rows[0].n as number; };
  expect(await count("platform_second_checks", "sc-helper")).toBeGreaterThan(0);
  await q("select public.platform_staff_grant('sc-helper', 'admin', 'ops')");
  expect(await count("platform_second_checks", "sc-helper")).toBe(0);
  expect(await count("platform_authenticators", "sc-helper")).toBe(1);
  await q("select public.platform_staff_revoke('sc-helper', 'ops')");
  for (const table of ["platform_authenticators", "platform_recovery_codes", "sessions"]) expect(await count(table, "sc-helper"), table).toBe(0);
  await expect(run("sc-helper", "s-helper", sql`select public.platform_check_state() as r`)).rejects.toThrow(refused("not staff"));
});

it("keeps the check tables out of the application's reach", async () => {
  for (const table of ["platform_second_checks", "platform_passkeys", "platform_authenticators", "platform_recovery_codes", "platform_challenges", "platform_check_attempts"])
    await expect(withUser(f.db, "sc-owner", async tx => { await tx.execute(sql`select set_config('app.platform_staff','on',true)`); await tx.execute(sql.raw(`select * from ${table}`)); }), table).rejects.toThrow();
});

const fromBase32 = (value: string) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", bits = [...value].map(c => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  return new Uint8Array(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
};
const codeAt = (secret: string, offset: number) => createOTP(fromBase32(secret), { digits: 6, period: 30 }).hotp(Math.floor(Date.now() / 30_000) + offset);

it("sets up an authenticator, passes with a code once, and passes with a recovery code", async () => {
  vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V1", "7a".repeat(32)); vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  await f.db.insert(users).values({ id: "sc-new", name: "sc-new", email: "sc-new@example.invalid", emailVerified: true });
  await q("select public.platform_staff_grant('sc-new', 'helper', 'ops')");
  const me: StaffIdentity = { userId: "sc-new", sessionId: await session("sc-new", "s-new"), email: "sc-new@example.invalid" };
  const made = await secondCheckAction(f.db, me, { action: "authenticator-start" }) as { secret: string; link: string };
  expect(made.link).toContain(`secret=${made.secret}`);
  await expect(secondCheckAction(f.db, me, { action: "authenticator-add", code: "000000" === await codeAt(made.secret, 0) ? "111111" : "000000" })).rejects.toMatchObject({ status: 400 });
  const { recoveryCodes } = await secondCheckAction(f.db, me, { action: "authenticator-add", code: await codeAt(made.secret, -1) }) as { recoveryCodes: string[] };
  expect(recoveryCodes).toHaveLength(10);
  expect(await secondCheckState(f.db, me)).toMatchObject({ authenticator: true, passkey: false, recoveryLeft: 10, passed: true });
  const later: StaffIdentity = { ...me, sessionId: await session("sc-new", "s-new-2") };
  expect((await secondCheckState(f.db, later)).passed).toBe(false);
  const next = await codeAt(made.secret, 0);
  await expect(secondCheckAction(f.db, later, { action: "code", code: next })).resolves.toEqual({ passed: true });
  await expect(secondCheckAction(f.db, later, { action: "code", code: next })).rejects.toMatchObject({ status: 400 });
  await expect(secondCheckAction(f.db, later, { action: "recovery", code: recoveryCodes[0]!.toLowerCase() })).resolves.toEqual({ passed: true });
  await expect(secondCheckAction(f.db, later, { action: "recovery", code: recoveryCodes[0]! })).rejects.toMatchObject({ status: 400 });
  // Nothing readable is stored, and another person's row would not open.
  await q("select set_config('app.platform_staff','on',false)");
  const stored = (await q("select secret from platform_authenticators where user_id='sc-new'")).rows[0].secret as string;
  expect(stored).not.toContain(made.secret);
  await expect(openSecret(stored, "sc-owner")).rejects.toThrow();
  expect((await q("select count(*)::int n from platform_recovery_codes where user_id='sc-new' and code_hash like '%-%'")).rows[0].n).toBe(0);
  const actions = (await q("select action from platform_staff_audit where actor_id='sc-new'")).rows.map(r => r.action);
  expect(actions).toEqual(expect.arrayContaining(["staff.check.failed", "staff.check.added", "staff.check.passed", "staff.check.recovery"]));
  // A passkey that was never registered passes nothing, and its challenge is used up.
  await secondCheckAction(f.db, later, { action: "passkey-options", purpose: "check" });
  await expect(secondCheckAction(f.db, later, { action: "passkey-check", response: { id: "unknown", rawId: "unknown", type: "public-key", response: {}, clientExtensionResults: {} } })).rejects.toMatchObject({ status: 400 });
  vi.unstubAllEnvs();
});

it("does nothing without its key, and reads codes made before a key was rotated", async () => {
  vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V1", ""); vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V2", "");
  await expect(sealSecret("x", "sc-new")).rejects.toMatchObject({ details: { code: "STAFF_CHECK_NOT_CONFIGURED" } });
  vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V1", "7a".repeat(32));
  const sealed = await sealSecret("ABCD", "sc-new"), [before] = await recoveryHashes("sc-new", "AAAAA-BBBBB");
  vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V2", "5c".repeat(32));
  expect(await openSecret(sealed, "sc-new")).toBe("ABCD");
  expect(await recoveryHashes("sc-new", "aaaaabbbbb")).toContain(before);
  expect(await matchingStep("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "287082", 59_000)).toBe(1);
  vi.unstubAllEnvs();
});

// A small software passkey (ES256, no attestation), so the whole ceremony is checked here: browsers allow none on the test server's IP address.
const cbor = (value: unknown): Buffer => {
  const head = (major: number, n: number) => n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === "string") return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  const entries = [...(value as Map<unknown, unknown>)];
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([k, v]) => [cbor(k), cbor(v)])]);
};
function softPasskey(origin: string, rpId: string) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" }), jwk = publicKey.export({ format: "jwk" });
  const id = randomBytes(16), sha = (data: Buffer | string) => createHash("sha256").update(data).digest();
  const client = (type: string, challenge: string, from = origin) => Buffer.from(JSON.stringify({ type, challenge, origin: from, crossOrigin: false }));
  const authData = (flags: number, count: number, extra = Buffer.alloc(0)) => { const n = Buffer.alloc(4); n.writeUInt32BE(count); return Buffer.concat([sha(rpId), Buffer.from([flags]), n, extra]); };
  const name = id.toString("base64url");
  return {
    create(challenge: string) {
      const key = cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, "base64url")], [-3, Buffer.from(jwk.y!, "base64url")]]));
      const data = authData(0x45, 0, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key]));
      return { id: name, rawId: name, type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: client("webauthn.create", challenge).toString("base64url"),
        attestationObject: cbor(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", data]])).toString("base64url"), transports: ["internal"] } };
    },
    get(challenge: string, count: number, { verified = true, from = origin } = {}) {
      const data = authData(verified ? 0x05 : 0x01, count), json = client("webauthn.get", challenge, from);
      return { id: name, rawId: name, type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: json.toString("base64url"), authenticatorData: data.toString("base64url"),
        signature: sign("sha256", Buffer.concat([data, sha(json)]), privateKey).toString("base64url") } };
    },
  };
}

it("registers a passkey and passes with it, and refuses another site, an unchecked person and a replay", async () => {
  vi.stubEnv("HARVEST_STAFF_CHECK_KEY_V1", "7a".repeat(32)); vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  await f.db.insert(users).values({ id: "sc-key", name: "sc-key", email: "sc-key@example.invalid", emailVerified: true });
  await q("select public.platform_staff_grant('sc-key', 'admin', 'ops')");
  const me: StaffIdentity = { userId: "sc-key", sessionId: await session("sc-key", "s-key"), email: "sc-key@example.invalid" };
  const device = softPasskey("http://localhost:3000", "localhost");
  const options = async (who: StaffIdentity, purpose: "setup" | "check") => (await secondCheckAction(f.db, who, { action: "passkey-options", purpose }) as { options: { challenge: string; userVerification?: string; rpId?: string } }).options;
  const add = await secondCheckAction(f.db, me, { action: "passkey-add", response: device.create((await options(me, "setup")).challenge) }) as { recoveryCodes: string[] };
  expect(add.recoveryCodes).toHaveLength(10);
  const later: StaffIdentity = { ...me, sessionId: await session("sc-key", "s-key-2") };
  const check = (response: unknown) => secondCheckAction(f.db, later, { action: "passkey-check", response });
  const first = await options(later, "check");
  expect(first).toMatchObject({ userVerification: "required", rpId: "localhost" });
  await expect(check(device.get(first.challenge, 1, { from: "https://example.invalid" }))).rejects.toMatchObject({ status: 400 });
  // The challenge went with that failed try.
  await expect(check(device.get(first.challenge, 1))).rejects.toMatchObject({ status: 400 });
  await expect(check(device.get((await options(later, "check")).challenge, 1, { verified: false }))).rejects.toMatchObject({ status: 400 });
  expect((await secondCheckState(f.db, later)).passed).toBe(false);
  const good = device.get((await options(later, "check")).challenge, 2);
  await expect(check(good)).resolves.toEqual({ passed: true });
  await expect(check(good)).rejects.toMatchObject({ status: 400 });
  expect((await secondCheckState(f.db, later)).passed).toBe(true);
  vi.unstubAllEnvs();
});
