import { createHmac, hkdfSync, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../src/db/schema";
import { testDatabase } from "../database";
import { requestError } from "../../src/i18n/errors";
import { makeAuth, otpPolicy, signInLimits } from "../../src/server/auth";
import { GET as getAuthRoute, POST as postAuthRoute } from "../../src/app/api/auth/[...all]/route";
const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth-instance", () => ({ getAuth: () => auth }));
vi.mock("resend", () => ({ Resend: class { emails = { send: mocks.send }; } }));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof makeAuth>;
const baseURL = "http://localhost:3000";
const email = "auth@example.test";
const secret = randomBytes(48).toString("base64url");
async function sendCode(target = email) {
  await auth.api.sendVerificationOTP({ body: { email: target, type: "sign-in" } });
  const message = mocks.send.mock.calls.at(-1)?.[0] as { text: string };
  const code = message.text.match(/\b\d{6}\b/)?.[0];
  if (!code) throw new Error("Expected a six-digit test code in mocked email");
  return code;
}
function authRequest(path: string, body?: unknown, headers?: Record<string, string>, origin = baseURL) {
  return new Request(`${origin}/api/auth${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", origin, "x-forwarded-for": "127.0.0.1", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function request(path: string, body?: unknown, headers?: Record<string, string>) {
  return auth.handler(authRequest(path, body, headers));
}
function sessionCookie(response: Response) {
  const cookie = response.headers.getSetCookie().find((value) => /^(?:__Secure-)?better-auth\.session_token=/.test(value));
  if (!cookie) throw new Error("Missing session cookie");
  return cookie;
}
async function signInThroughRoute(target: string, origin: string) {
  const response = await postAuthRoute(authRequest("/sign-in/email-otp", { email: target, otp: await sendCode(target) }, undefined, origin));
  expect(response.status).toBe(200);
  return response;
}
beforeAll(async () => {
  process.env.RESEND_API_KEY = "re_test_mock_only";
  process.env.EMAIL_FROM = "Harvest <test@example.test>";
  fixture = await testDatabase();
  auth = makeAuth(fixture.db, { secret, baseURL });
});
beforeEach(async () => {
  await fixture.admin.query("delete from verifications; delete from otp_cooldowns; delete from rate_limits");
  mocks.send.mockReset(); mocks.send.mockResolvedValue({ data: { id: "mock" }, error: null });
});
afterAll(async () => { vi.unstubAllEnvs(); delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM; await fixture?.close(); });
describe("Better Auth email code against PostgreSQL; Resend is always mocked", () => {
  it("stores only a keyed hash with ten-minute expiry and never a password", async () => {
    const code = await sendCode();
    expect(code).toMatch(/^\d{6}$/);
    const { rows: [record] } = await fixture.admin.query("select value, expires_at from verifications");
    const key = hkdfSync("sha256", secret, "Harvest", "sign-in-email-otp:v1", 32);
    expect(record.value).toBe(`${createHmac("sha256", key).update(JSON.stringify([email, code])).digest("hex")}:0`);
    expect(record.value).toMatch(/^[a-f0-9]{64}:0$/); expect(record.value).not.toBe(`${code}:0`);
    expect(record.expires_at.getTime() - Date.now()).toBeGreaterThan(590_000);
    expect(record.expires_at.getTime() - Date.now()).toBeLessThanOrEqual(600_000);
  });
  it("signs in, persists and verifies the cookie session, audits sign-in and consumes the OTP", async () => {
    const code = await sendCode();
    const response = await request("/sign-in/email-otp", { email, otp: code });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    expect(cookie?.startsWith("better-auth.session_token=")).toBe(true);
    expect(response.headers.getSetCookie().some((value) => value.includes("HttpOnly") && value.includes("SameSite=Lax"))).toBe(true);
    const session = await request("/get-session", undefined, { cookie: cookie! });
    const body = await session.json();
    expect(body.user.email).toBe(email); expect(body.user.emailVerified).toBe(true);
    expect((await fixture.admin.query("select action from audit_logs where actor_id = $1", [body.user.id])).rows).toContainEqual({ action: "auth.sign_in" });
    expect((await fixture.admin.query("select * from accounts where password is not null")).rows).toEqual([]);
    expect((await request("/sign-in/email-otp", { email, otp: code })).status).not.toBe(200);
    expect((await request("/sign-out", {}, { cookie: cookie! })).status).toBe(200);
    expect(await (await request("/get-session", undefined, { cookie: cookie! })).json()).toBeNull();
  });
  it("rejects expired codes", async () => {
    const code = await sendCode();
    await fixture.admin.query("update verifications set expires_at = now() - interval '1 second'");
    await expect(auth.api.signInEmailOTP({ body: { email, otp: code } })).rejects.toThrow();
  });
  it("invalidates the code after five wrong attempts", async () => {
    const code = await sendCode(); const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(auth.api.signInEmailOTP({ body: { email, otp: wrong } })).rejects.toThrow();
    await expect(auth.api.signInEmailOTP({ body: { email, otp: code } })).rejects.toThrow();
  });
  it("enforces a shared, case-insensitive cooldown without replacing the previous code", async () => {
    const code = await sendCode();
    await expect(auth.api.sendVerificationOTP({ body: { email: email.toUpperCase(), type: "sign-in" } })).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect((await auth.api.signInEmailOTP({ body: { email, otp: code } })).user.email).toBe(email);
  });
  it("rotates codes after the cooldown and invalidates the old code", async () => {
    const oldCode = await sendCode();
    await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
    const code = await sendCode();
    expect((await fixture.admin.query("select * from verifications")).rowCount).toBe(1);
    if (code !== oldCode) await expect(auth.api.signInEmailOTP({ body: { email, otp: oldCode } })).rejects.toThrow();
    expect((await auth.api.signInEmailOTP({ body: { email, otp: code } })).user.email).toBe(email);
  });
  it("does not enable passwords or OAuth and rejects non-sign-in OTP requests", async () => {
    expect((await request("/sign-in/email", { email, password: "unused" })).status).not.toBe(200);
    expect((await request("/sign-in/social", { provider: "google" })).status).not.toBe(200);
    await expect(auth.api.sendVerificationOTP({ body: { email, type: "forget-password" } })).rejects.toThrow();
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("surfaces Resend failures without exposing provider details", async () => {
    mocks.send.mockResolvedValue({ error: { message: "private provider detail" } });
    await expect(sendCode()).rejects.toThrow("Email delivery failed");
    expect((await fixture.admin.query("select * from verifications")).rowCount).toBe(0);
    mocks.send.mockResolvedValue({ data: { id: "mock" }, error: null });
    const code = await sendCode();
    expect((await fixture.admin.query("select cardinality(issued_at) as count from otp_cooldowns")).rows[0].count).toBe(1);
    expect((await auth.api.signInEmailOTP({ body: { email, otp: code } })).user.email).toBe(email);
  });
  it("does not let a delayed delivery failure clear a newer cooldown or code", async () => {
    let failDelivery!: (result: { error: { message: string } }) => void;
    mocks.send.mockImplementationOnce(() => new Promise((resolve) => { failDelivery = resolve; }));
    const delayed = auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } }).catch((error: unknown) => error);
    await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
    const code = await sendCode();
    failDelivery({ error: { message: "private provider detail" } });
    expect(await delayed).toBeInstanceOf(Error);
    await expect(sendCode()).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    expect((await auth.api.signInEmailOTP({ body: { email, otp: code } })).user.email).toBe(email);
  });
  it("does not accept a code hash copied to another email", async () => {
    const code = await sendCode();
    const other = "other@example.test";
    await sendCode(other);
    await fixture.admin.query("update verifications set value = (select value from verifications where identifier = $1) where identifier = $2", [`sign-in-otp-${email}`, `sign-in-otp-${other}`]);
    await expect(auth.api.signInEmailOTP({ body: { email: other, otp: code } })).rejects.toThrow();
    expect((await auth.api.signInEmailOTP({ body: { email: email.toUpperCase(), otp: code } })).user.email).toBe(email);
  });
  it("atomically caps parallel per-email issuance at five per rolling hour", async () => {
    for (let i = 0; i < 4; i++) {
      await sendCode();
      await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
    }
    const pool = new Pool({ connectionString: fixture.appURL, max: 10 });
    const concurrentAuth = makeAuth(drizzle(pool, { schema }), { secret, baseURL });
    try {
      const results = await Promise.allSettled(Array.from({ length: 10 }, (_, i) =>
        concurrentAuth.api.sendVerificationOTP({ body: { email: i % 2 ? email.toUpperCase() : email, type: "sign-in" } })));
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ status: "TOO_MANY_REQUESTS" });
    } finally { await pool.end(); }
    expect(mocks.send).toHaveBeenCalledTimes(5);
    await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
    await expect(sendCode()).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    await fixture.admin.query("update otp_cooldowns set issued_at = array(select t - interval '61 minutes' from unnest(issued_at) t)");
    await sendCode();
    expect(mocks.send).toHaveBeenCalledTimes(6);
  });
  it("caps per-email issuance at twenty per rolling day even after hourly windows expire", async () => {
    for (let hour = 0; hour < 4; hour++) {
      for (let i = 0; i < 5; i++) {
        await sendCode();
        await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
      }
      await fixture.admin.query("update otp_cooldowns set issued_at = array(select t - interval '2 hours' from unnest(issued_at) t)");
    }
    await expect(sendCode(email.toUpperCase())).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    expect(mocks.send).toHaveBeenCalledTimes(20);
    await fixture.admin.query("update otp_cooldowns set issued_at = array(select t - interval '25 hours' from unnest(issued_at) t)");
    await sendCode();
    expect((await fixture.admin.query("select cardinality(issued_at) as count from otp_cooldowns")).rows[0].count).toBe(1);
  });
  it("bounds guesses across resends by the issuance cap", async () => {
    for (let send = 0; send < 5; send++) {
      const code = await sendCode();
      const wrong = code === "000000" ? "111111" : "000000";
      for (let guess = 0; guess < 5; guess++) await expect(auth.api.signInEmailOTP({ body: { email, otp: wrong } })).rejects.toThrow();
      await expect(auth.api.signInEmailOTP({ body: { email, otp: code } })).rejects.toThrow();
      await fixture.admin.query("update otp_cooldowns set sent_at = now() - interval '61 seconds'");
    }
    await expect(sendCode()).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    expect(mocks.send).toHaveBeenCalledTimes(5);
    expect((await fixture.admin.query("select * from verifications")).rowCount).toBe(0);
  });
  it("counts at most five attempts for ten parallel wrong guesses on separate connections", async () => {
    // Observe every committed increment, including records later consumed/deleted.
    await fixture.admin.query(`
      create table otp_attempt_observations (attempt integer not null);
      grant insert on otp_attempt_observations to harvest_app;
      create function observe_otp_attempt() returns trigger language plpgsql as $$
        begin insert into otp_attempt_observations values (split_part(new.value, ':', 2)::integer); return new; end;
      $$;
      create trigger observe_otp_attempt after insert on verifications for each row execute function observe_otp_attempt();
    `);
    const pool = new Pool({ connectionString: fixture.appURL, max: 10 });
    const concurrentAuth = makeAuth(drizzle(pool, { schema }), { secret, baseURL });
    try {
      const code = await sendCode();
      const wrong = code === "000000" ? "111111" : "000000";
      const results = await Promise.allSettled(Array.from({ length: 10 }, () => concurrentAuth.api.signInEmailOTP({ body: { email, otp: wrong } })));
      expect(results.every((result) => result.status === "rejected")).toBe(true);
      const { rows: observations } = await fixture.admin.query("select attempt from otp_attempt_observations where attempt > 0 order by attempt");
      expect(observations.length).toBeGreaterThan(0);
      expect(observations.length).toBeLessThanOrEqual(5);
      expect(observations.map((row) => row.attempt)).toEqual(Array.from({ length: observations.length }, (_, i) => i + 1));
      const { rows } = await fixture.admin.query("select value from verifications");
      if (rows.length) {
        const attempts = Number(rows[0].value.split(":").at(-1));
        expect(attempts).toBeGreaterThan(0);
        expect(attempts).toBeLessThanOrEqual(5);
        for (let i = attempts; i < 5; i++) await expect(concurrentAuth.api.signInEmailOTP({ body: { email, otp: wrong } })).rejects.toThrow();
      }
      await expect(concurrentAuth.api.signInEmailOTP({ body: { email, otp: code } })).rejects.toThrow();
      expect((await fixture.admin.query("select max(attempt) as max, count(*)::integer as count from otp_attempt_observations where attempt > 0")).rows[0]).toEqual({ max: 5, count: 5 });
    } finally {
      await pool.end();
      await fixture.admin.query("drop trigger observe_otp_attempt on verifications; drop function observe_otp_attempt(); drop table otp_attempt_observations");
    }
  });
  it("rejects missing or untrusted forwarded IPs before creating any shared bucket", async () => {
    for (const value of ["", "198.51.100.1, 192.0.2.10", "invalid"]) {
      for (let i = 0; i < 4; i++) {
        expect((await request("/email-otp/send-verification-otp", { email: `missing${i}@example.test`, type: "sign-in" }, { "x-forwarded-for": value })).status).toBe(503);
      }
    }
    const missing = new Request(`${baseURL}/api/auth/sign-in/email-otp`, { method: "POST", headers: { "content-type": "application/json", origin: baseURL }, body: JSON.stringify({ email, otp: "000000" }) });
    expect((await auth.handler(missing)).status).toBe(503);
    expect((await fixture.admin.query("select * from rate_limits")).rowCount).toBe(0);
    expect(mocks.send).not.toHaveBeenCalled();
    expect((await request("/email-otp/send-verification-otp", { email, type: "sign-in" })).status).toBe(200);
  });
  it("resolves configured multi-hop proxy chains into independent client limits", async () => {
    const proxyAuth = makeAuth(fixture.db, { secret, baseURL, ipAddressHeaders: ["x-ingress-client-ip"], trustedProxies: ["192.0.2.10/32", "192.0.2.11"] });
    for (let client = 1; client <= 2; client++) {
      const statuses: number[] = [];
      for (let i = 0; i <= signInLimits().sendPerMinute; i++) {
        const response = await proxyAuth.handler(new Request(`${baseURL}/api/auth/email-otp/send-verification-otp`, {
          method: "POST", headers: { "content-type": "application/json", origin: baseURL,
            "x-forwarded-for": "203.0.113.9", "x-ingress-client-ip": `203.0.113.${i + 10}, 198.51.100.${client}, 192.0.2.10, 192.0.2.11` },
          body: JSON.stringify({ email: `client${client}-${i}@example.test`, type: "sign-in" }),
        }));
        statuses.push(response.status);
      }
      expect(statuses).toEqual([...Array<number>(signInLimits().sendPerMinute).fill(200), 429]);
    }
    const { rows } = await fixture.admin.query("select key from rate_limits");
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.key.split("|")[0]).sort()).toEqual(["198.51.100.1", "198.51.100.2"]);
  });
  const roomy = { sendPerMinute: 100, sendPerHour: 100, checkPerMinute: 100, requestsPerMinute: 100, mailsPerDay: null };
  it("lets thirty people behind one address get in within minutes, without counting session reads", async () => {
    // A congregation on one network: each asks for a code, types it, and the app reads the session as they move about.
    const church = makeAuth(fixture.db, { secret, baseURL, limits: roomy });
    for (let person = 0; person < 30; person++) {
      const own = `member${person}@example.test`;
      expect((await church.handler(authRequest("/email-otp/send-verification-otp", { email: own, type: "sign-in" }))).status, own).toBe(200);
      const code = (mocks.send.mock.calls.at(-1)![0] as { text: string }).text.match(/\b\d{6}\b/)![0];
      const signedIn = await church.handler(authRequest("/sign-in/email-otp", { email: own, otp: code }));
      expect(signedIn.status, own).toBe(200);
      for (let read = 0; read < 3; read++) expect((await church.handler(authRequest("/get-session", undefined, { cookie: sessionCookie(signedIn) }))).status).toBe(200);
    }
    expect((await fixture.admin.query("select key from rate_limits where key like '%get-session%'")).rowCount).toBe(0);
  }, 60_000);
  it("counts a window from its first request, so steady use does not add up", async () => {
    const steady = makeAuth(fixture.db, { secret, baseURL, limits: { ...roomy, sendPerMinute: 3, sendPerHour: null } });
    const ask = async (n: number) => (await steady.handler(authRequest("/email-otp/send-verification-otp", { email: `steady${n}@example.test`, type: "sign-in" }))).status;
    // 40 seconds apart: never a quiet minute between two, and still no more than the limit in any window.
    for (let n = 0; n < 9; n++) {
      expect(await ask(n), String(n)).toBe(200);
      await fixture.admin.query("update rate_limits set last_request = last_request - 40000");
    }
  });
  it("reads each limit from its setting and keeps the built-in one otherwise", () => {
    expect(signInLimits({})).toEqual({ sendPerMinute: 3, sendPerHour: null, checkPerMinute: 10, requestsPerMinute: 30, mailsPerDay: null });
    expect(signInLimits({ HARVEST_SIGNIN_SEND_PER_MINUTE: "7", HARVEST_SIGNIN_SEND_PER_HOUR: " 70 ", HARVEST_SIGNIN_CHECK_PER_MINUTE: "0", HARVEST_SIGNIN_REQUESTS_PER_MINUTE: "x", HARVEST_SIGNIN_MAILS_PER_DAY: "9" }))
      .toEqual({ sendPerMinute: 7, sendPerHour: 70, checkPerMinute: 10, requestsPerMinute: 30, mailsPerDay: 9 });
  });
  it("says how long to wait, for one email, for one address's minute and for its hour", async () => {
    const own = "waits@example.test", ask = (handler: (request: Request) => Promise<Response>, email: string) => handler(authRequest("/email-otp/send-verification-otp", { email, type: "sign-in" }));
    expect((await ask(auth.handler, own)).status).toBe(200);
    const again = await ask(auth.handler, own);
    expect(again.status).toBe(429);
    const body = await again.json() as { code: string; retryAfter: number };
    expect(body.code).toBe("EMAIL_LIMIT");
    expect(body.retryAfter).toBeGreaterThan(0);
    expect(body.retryAfter).toBeLessThanOrEqual(otpPolicy.cooldownSeconds);
    await fixture.admin.query("delete from rate_limits");
    const hourly = makeAuth(fixture.db, { secret, baseURL, limits: { ...roomy, sendPerHour: 2 } });
    for (const email of ["a@example.test", "b@example.test"]) expect((await ask(hourly.handler, email)).status).toBe(200);
    const third = await ask(hourly.handler, "c@example.test");
    expect(third.status).toBe(429);
    const network = await third.json() as { code: string; retryAfter: number };
    expect(network.code).toBe("NETWORK_LIMIT");
    expect(network.retryAfter).toBeGreaterThan(otpPolicy.cooldownSeconds);
  });
  it("stops sending code mails at the day's total, says when to try again, and warns at half", async () => {
    const small = makeAuth(fixture.db, { secret, baseURL, limits: { ...roomy, mailsPerDay: 4 } }), alert = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ask = (email: string) => small.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    try {
      for (const email of ["one@example.test", "two@example.test", "three@example.test", "four@example.test"]) await ask(email);
      expect(alert.mock.calls.filter(([line]) => String(line).includes("sign_in_mail_alert"))).toHaveLength(1);
      const failure = await ask("five@example.test").catch((error: { body: { code: string; retryAt: string } }) => error);
      expect(failure).toMatchObject({ status: "TOO_MANY_REQUESTS", body: { code: "MAIL_TOTAL" } });
      const freeAt = new Date((failure as { body: { retryAt: string } }).body.retryAt).getTime();
      expect(freeAt - Date.now()).toBeGreaterThan(23 * 3_600_000);
      expect(mocks.send).toHaveBeenCalledTimes(4);
    } finally { alert.mockRestore(); }
  });
  it("counts toward the day's total only the mails that really went out", async () => {
    const small = makeAuth(fixture.db, { secret, baseURL, limits: { ...roomy, mailsPerDay: 1 } });
    const ask = (email: string) => small.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
    try {
      // Not invited: the same answer, no mail, and nothing taken from the day's room.
      for (const email of ["stranger1@example.test", "stranger2@example.test"]) await ask(email);
      expect(mocks.send).not.toHaveBeenCalled();
    } finally { vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", ""); }
    await ask("welcome@example.test");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    await expect(ask("later@example.test")).rejects.toMatchObject({ body: { code: "MAIL_TOTAL" } });
  }, 30_000);
  it("takes a place in the day's total before sending, gives it back when nothing went out, and can be switched off", async () => {
    const small = makeAuth(fixture.db, { secret, baseURL, limits: { ...roomy, mailsPerDay: 3 } }), alert = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ask = (n: number) => small.api.sendVerificationOTP({ body: { email: `together${n}@example.test`, type: "sign-in" } });
    try {
      await Promise.allSettled(Array.from({ length: 20 }, (_, n) => ask(n)));
      expect(mocks.send).toHaveBeenCalledTimes(3);
      await fixture.admin.query("delete from rate_limits");
      mocks.send.mockResolvedValueOnce({ data: null, error: { name: "application_error", message: "down" } });
      await expect(ask(100)).rejects.toBeTruthy();
      expect((await fixture.admin.query("select * from rate_limits where key like 'sign-in-mail:%'")).rowCount).toBe(0);
    } finally { alert.mockRestore(); }
    mocks.send.mockClear();
    for (const limits of [{ ...roomy, mailsPerDay: 0 }, { ...roomy, mailOff: true }]) {
      const off = makeAuth(fixture.db, { secret, baseURL, limits });
      await expect(off.api.sendVerificationOTP({ body: { email: "nobody@example.test", type: "sign-in" } })).rejects.toMatchObject({ status: "TOO_MANY_REQUESTS" });
    }
    expect(mocks.send).not.toHaveBeenCalled();
    expect(signInLimits({ HARVEST_SIGNIN_MAILS_PER_DAY: "0" }).mailsPerDay).toBe(0);
    expect(signInLimits({ HARVEST_SIGNIN_MAIL: "OFF" }).mailOff).toBe(true);
  }, 30_000);
  it("says a code no longer works after too many wrong tries, and only then", async () => {
    const code = await sendCode("tries@example.test"), wrong = code === "000000" ? "000001" : "000000";
    const answers: unknown[] = [];
    for (let i = 0; i <= otpPolicy.attempts; i++) answers.push((await (await request("/sign-in/email-otp", { email: "tries@example.test", otp: wrong })).json() as { code: string }).code);
    expect(answers).toEqual([...Array<string>(otpPolicy.attempts).fill("INVALID_OTP"), "TOO_MANY_ATTEMPTS"]);
    expect(requestError({ code: "TOO_MANY_ATTEMPTS" })).toBe("This code no longer works. Ask for a new one.");
  });
  it("persists HTTP rate limits across auth instances", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= signInLimits().sendPerMinute; i++) statuses.push((await request("/email-otp/send-verification-otp", { email: `rate${i}@example.test`, type: "sign-in" })).status);
    expect(statuses).toEqual([...Array<number>(signInLimits().sendPerMinute).fill(200), 429]);
    const secondAuth = makeAuth(fixture.db, { secret: randomBytes(48).toString("base64url"), baseURL });
    const response = await secondAuth.handler(new Request(`${baseURL}/api/auth/email-otp/send-verification-otp`, { method: "POST", headers: { "content-type": "application/json", origin: baseURL, "x-forwarded-for": "127.0.0.1" }, body: JSON.stringify({ email: "rate-new@example.test", type: "sign-in" }) }));
    expect(response.status).toBe(429);
  });

  it("uses a private HTTPS cookie, refreshes active sessions and expires idle sessions", async () => {
    const origin = "https://signin.example.test";
    const target = "cookie-test@example.test";
    const localAuth = auth;
    vi.stubEnv("BETTER_AUTH_URL", origin);
    auth = makeAuth(fixture.db, { secret, baseURL: origin });
    try {
      const signed = await signInThroughRoute(target, origin);
      const header = sessionCookie(signed), cookie = header.split(";")[0];
      expect(header).toMatch(/^__Secure-better-auth\.session_token=/);
      for (const attribute of ["HttpOnly", "Secure", "SameSite=Lax", "Max-Age=604800", "Path=/"]) {
        expect(header.split("; ").slice(1)).toContain(attribute);
      }
      expect(signed.headers.get("cache-control")).toBe("private, no-store");
      const { user, ...payload } = await signed.json();
      expect(payload).not.toHaveProperty("token");
      const session = () => getAuthRoute(authRequest("/get-session", undefined, { cookie }, origin));
      const before = await session();
      expect((await before.json()).session).not.toHaveProperty("token");
      expect(before.headers.get("cache-control")).toBe("private, no-store");
      const expiry = async () => (await fixture.admin.query("select expires_at from sessions where user_id=$1", [user.id])).rows[0].expires_at.getTime();
      expect(await expiry()).toBeGreaterThan(Date.now() + 603_000_000);
      await fixture.admin.query("update sessions set expires_at=now()+interval '5 days', updated_at=now()-interval '2 days' where user_id=$1", [user.id]);
      expect((await (await session()).json()).user.id).toBe(user.id);
      expect(await expiry()).toBeGreaterThan(Date.now() + 603_000_000);
      await fixture.admin.query("update sessions set expires_at=now()-interval '1 second', updated_at=now()-interval '7 days' where user_id=$1", [user.id]);
      expect(await (await session()).json()).toBeNull();
    } finally { auth = localAuth; vi.unstubAllEnvs(); }
  });

  it("revokes all of the caller's sessions and leaves another account signed in", async () => {
    vi.stubEnv("BETTER_AUTH_URL", baseURL);
    const target = "all-devices@example.test";
    try {
      const first = sessionCookie(await signInThroughRoute(target, baseURL)).split(";")[0];
      await fixture.admin.query("update otp_cooldowns set sent_at=now()-interval '61 seconds' where email=$1", [target]);
      const second = sessionCookie(await signInThroughRoute(target, baseURL)).split(";")[0];
      const peer = sessionCookie(await signInThroughRoute("peer-device@example.test", baseURL)).split(";")[0];
      expect(first).not.toBe(second);
      for (const cookie of [first, second, peer]) {
        const response = await getAuthRoute(authRequest("/get-session", undefined, { cookie }));
        expect(await response.json()).toHaveProperty("user");
      }
      expect((await postAuthRoute(authRequest("/revoke-sessions", {}))).status).toBe(401);
      const revoked = await postAuthRoute(authRequest("/revoke-sessions", {}, { cookie: first }));
      expect(revoked.status).toBe(200);
      expect(sessionCookie(revoked).split("; ")).toContain("Max-Age=0");
      for (const cookie of [first, second]) {
        expect(await (await getAuthRoute(authRequest("/get-session", undefined, { cookie }))).json()).toBeNull();
      }
      expect(await (await getAuthRoute(authRequest("/get-session", undefined, { cookie: peer }))).json()).toHaveProperty("user");
    } finally { vi.unstubAllEnvs(); }
  });

  it("requires the configured origin on every exposed auth mutation", async () => {
    vi.stubEnv("BETTER_AUTH_URL", baseURL);
    try {
      for (const path of ["/email-otp/send-verification-otp", "/sign-in/email-otp", "/sign-out", "/revoke-sessions"]) {
        const missing = authRequest(path, {});
        missing.headers.delete("origin");
        expect((await postAuthRoute(missing)).status).toBe(403);
        expect((await postAuthRoute(authRequest(path, {}, { origin: "https://foreign.example.test" }))).status).toBe(403);
      }
      expect(mocks.send).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });

  it("rate-limits verification by client IP without logging codes", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const standard = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const code = await sendCode();
      const wrong = code === "000000" ? "111111" : "000000";
      for (let attempt = 0; attempt < signInLimits().checkPerMinute; attempt++) {
        const response = await request("/sign-in/email-otp", { email, otp: wrong });
        expect(response.status).toBeLessThan(429);
        expect(response.ok).toBe(false);
      }
      expect((await request("/sign-in/email-otp", { email, otp: wrong })).status).toBe(429);
      expect((await request("/sign-in/email-otp", { email, otp: wrong }, { "x-forwarded-for": "198.51.100.91" })).status).toBeLessThan(429);
      mocks.send.mockResolvedValue({ error: { message: `Synthetic provider detail containing ${code}` } });
      await expect(sendCode("log-failure@example.test")).rejects.toThrow("Email delivery failed");
      const output = JSON.stringify([log.mock.calls, warn.mock.calls, info.mock.calls, standard.mock.calls]);
      expect(output).not.toContain(code);
      expect(output).not.toContain(wrong);
      expect(output).not.toContain("Synthetic provider detail");
    } finally { vi.restoreAllMocks(); }
  });

  it("sends the sign-in code through the Cloudflare binding when EMAIL_PROVIDER chooses it, and releases the reservation on failure", async () => {
    const binding = { send: vi.fn(async () => ({ messageId: "fake" })) };
    const cloudflare = makeAuth(fixture.db, { secret, baseURL, mail: { provider: "cloudflare", binding, from: "Harvest <noreply@example.test>" } });
    const target = "cloudflare-path@example.test";
    await cloudflare.api.sendVerificationOTP({ body: { email: target, type: "sign-in" } });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(binding.send).toHaveBeenCalledTimes(1);
    const sent = (binding.send.mock.calls[0] as unknown as [{ to: string; text: string; replyTo: string }])[0];
    expect(sent).toMatchObject({ to: target, replyTo: "noreply@example.test" });
    const code = sent.text.match(/\b\d{6}\b/)?.[0];
    expect((await cloudflare.handler(authRequest("/sign-in/email-otp", { email: target, otp: code }))).status).toBe(200);

    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const failing = "cloudflare-failure@example.test";
      binding.send.mockRejectedValueOnce(new Error(`synthetic binding error for ${failing}`));
      await expect(cloudflare.api.sendVerificationOTP({ body: { email: failing, type: "sign-in" } })).rejects.toThrow("Email delivery failed");
      // The cooldown reservation is released, so the person can retry at once.
      expect((await fixture.admin.query("select sent_at from otp_cooldowns where email = $1 and sent_at > '-infinity'", [failing])).rows).toEqual([]);
      expect(JSON.stringify(log.mock.calls)).not.toContain(failing);
    } finally { vi.restoreAllMocks(); }
  });
});
describe("staging real sign-in codes (fake Cloudflare binding; no real email)", () => {
  const allowed = "owner@harvest-fixture.org";
  const synthetic = "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b@example.invalid";
  const binding = { send: vi.fn<(message: { to: string; text: string }) => Promise<{ messageId: string }>>(async () => ({ messageId: "fake" })) };
  const stagingAuth = () => makeAuth(fixture.db, { secret, baseURL,
    mail: { provider: "resend", apiKey: "re_test_mock_only", from: "fixture@example.invalid" },
    stagingRealSignInMail: { allowlist: [allowed], mail: { provider: "cloudflare", binding, from: "Harvest Staging <noreply@harvest-fixture.org>" } } });
  beforeEach(() => { binding.send.mockClear(); });
  it("sends the allowlisted code through the binding and signs in with it", async () => {
    const real = stagingAuth();
    await real.api.sendVerificationOTP({ body: { email: allowed.toUpperCase(), type: "sign-in" } });
    expect(binding.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).not.toHaveBeenCalled();
    const code = binding.send.mock.lastCall![0].text.match(/\b\d{6}\b/)![0];
    expect((await real.api.signInEmailOTP({ body: { email: allowed, otp: code } })).user.email).toBe(allowed);
  });
  it("keeps synthetic users on the mailbox and refuses anyone else, releasing the cooldown", async () => {
    const real = stagingAuth();
    await real.api.sendVerificationOTP({ body: { email: synthetic, type: "sign-in" } });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    const other = "someone@harvest-fixture.org";
    await expect(real.api.sendVerificationOTP({ body: { email: other, type: "sign-in" } })).rejects.toThrow();
    expect(binding.send).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect((await fixture.admin.query("select 1 from verifications where identifier = $1", [`sign-in-otp-${other}`])).rowCount).toBe(0);
    expect((await fixture.admin.query("select sent_at from otp_cooldowns where email = $1", [other])).rows[0]?.sent_at).toBe(-Infinity);
  });
});
