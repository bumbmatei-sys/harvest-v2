import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
const sends = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("resend", () => ({ Resend: class { emails = { send: sends.send }; } }));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { makeAuth } from "../../src/server/auth";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { linkMaySignUp, maySignUp, signInLinkHeader } from "../../src/server/signup-gate";
import { createWorkspace } from "../../src/server/workspaces";

// U01-12: with sign-up by invitation on, only a known or invited address gets a code and an account. Made-up people; nothing is sent.
const origin = "http://localhost:3000";
const mails = () => sends.send.mock.calls.map((call) => String((call[0] as { to: string }).to));
let f: Awaited<ReturnType<typeof testDatabase>>, auth: ReturnType<typeof makeAuth>, tenant: string, community: string;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("RESEND_API_KEY", "re_test_mock_only");
  vi.stubEnv("EMAIL_FROM", "Harvest <test@example.test>");
  sends.send.mockResolvedValue({ data: { id: "mock" }, error: null });
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values({ id: "su-owner", name: "Owner", email: "su-owner@example.invalid", emailVerified: true });
  tenant = (await createWorkspace(f.db, "su-owner", "Fixture church", "church")).tenantId;
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  community = (await (await import("../../src/server/communities")).createCommunity(f.db, "su-owner", tenant, { name: "Fixture circle", slug: "su-circle" })).id;
  auth = makeAuth(f.db, { secret: "s".repeat(40), baseURL: origin });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

const post = (path: string, body: unknown, ip: string) => auth.handler(new Request(`${origin}/api/auth${path}`, {
  method: "POST", headers: { origin, "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) }));
let n = 0;
const ask = (email: string) => post("/email-otp/send-verification-otp", { email, type: "sign-in" }, `10.1.${++n}.1`);

it("answers every address alike, sends a code only to a known or invited one, and refuses the account too", async () => {
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
  const answers = [];
  for (const email of ["su-owner@example.invalid", "su-unknown@example.invalid"]) {
    const response = await ask(email);
    answers.push([response.status, await response.text()]);
  }
  expect(answers[0]).toEqual(answers[1]);
  expect(mails()).toEqual(["su-owner@example.invalid"]);
  // A guessed or injected code opens no account either.
  await expect(auth.api.signInEmailOTP({ body: { email: "su-unknown@example.invalid", otp: "000000" } })).rejects.toBeTruthy();
  expect((await f.admin.query("select 1 from users where email='su-unknown@example.invalid'")).rows).toEqual([]);
});

it("counts the list and each kind of open invitation, and nothing closed or out of date", async () => {
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
  const may = (email: string) => maySignUp(f.db, email);
  for (const email of ["su-listed", "su-team", "su-circle", "su-gone"].map((name) => `${name}@example.invalid`)) expect(await may(email), email).toBe(false);
  await f.admin.query("insert into signup_allowlist(email, added_by) values ('su-listed@example.invalid','test')");
  await f.admin.query("insert into workspace_invitations(tenant_id,email,role,token_hash,created_by) values ($1,'su-team@example.invalid','member',$2,'su-owner'),($1,'su-gone@example.invalid','member',$3,'su-owner')", [tenant, hash("a"), hash("b")]);
  await f.admin.query("update workspace_invitations set created_at = now() - interval '20 days', expires_at = now() - interval '6 days' where email='su-gone@example.invalid'");
  await f.admin.query("insert into community_invites (id, tenant_id, community_id, email_hash, email_hint, token_hash, expires_at, created_by) values ($1,$2,$3,$4,'s•••@example.invalid',$5, now() + interval '1 day','su-owner')",
    [randomUUID(), tenant, community, hash("su-circle@example.invalid"), hash("c")]);
  expect(await may("SU-Listed@example.invalid")).toBe(true);
  expect(await may("su-team@example.invalid")).toBe(true);
  expect(await may("su-circle@example.invalid")).toBe(true);
  expect(await may("su-gone@example.invalid")).toBe(false);
  await expect(f.pool.query("select * from signup_allowlist")).rejects.toThrow(/permission denied/);
  // The app may only ask about one address.
  expect((await f.pool.query("select public.signup_allowed('su-listed@example.invalid') as ok")).rows).toEqual([{ ok: true }]);
});

it("lets only Harvest's list start a ministry; others invited keep their free account", async () => {
  await f.db.insert(users).values([
    { id: "su-invited", name: "Invited", email: "su-invited@example.invalid", emailVerified: true },
    { id: "su-starter", name: "Starter", email: "su-Starter@example.invalid", emailVerified: true },
  ]);
  await f.admin.query("insert into signup_allowlist(email, added_by) values ('su-starter@example.invalid','test')");
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
  await expect(createWorkspace(f.db, "su-invited", "Not yet", "church")).rejects.toMatchObject({ status: 403, message: "New ministries are by invitation for now." });
  expect((await createWorkspace(f.db, "su-starter", "Listed church", "church")).tenantId).toBeTruthy();
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "");
  expect((await createWorkspace(f.db, "su-invited", "Now open", "church")).tenantId).toBeTruthy();
});

it("sends a newcomer from a ministry's open community link or QR code a code, and nobody from a hidden, closed or made-up one", async () => {
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
  const from = (next: string) => linkMaySignUp(f.db, new Headers({ [signInLinkHeader]: next }));
  const state = (status: string, open: boolean, visibility = "listed") => f.admin.query("update communities set status=$2, allow_open=$3, allow_apply=false, visibility=$4 where id=$1", [community, status, open, visibility]);
  await state("draft", true);
  expect(await from("/communities/su-circle")).toBe(false);
  await state("published", false);
  expect(await from("/communities/su-circle")).toBe(false);
  await state("published", true, "hidden");
  expect(await from("/communities/su-circle")).toBe(false);
  await state("published", true);
  expect(await from("/communities/su-circle")).toBe(true);
  expect(await from(`/communities/su-circle?qr=${"a".repeat(32)}`)).toBe(true);
  for (const next of ["/communities/no-such-circle", "/communities/su-circle/join", "/profile", "https://elsewhere.invalid/communities/su-circle"]) expect(await from(next), next).toBe(false);
  expect(await linkMaySignUp(f.db, new Headers())).toBe(false);
  expect(await linkMaySignUp(f.db, new Headers({ cookie: "harvest_connect_flow=made-up" }))).toBe(false);

  const before = mails().length;
  const response = await auth.handler(new Request(`${origin}/api/auth/email-otp/send-verification-otp`, {
    method: "POST", headers: { origin, "content-type": "application/json", "x-forwarded-for": "10.2.0.1", [signInLinkHeader]: "/communities/su-circle" },
    body: JSON.stringify({ email: "su-newcomer@example.invalid", type: "sign-in" }) }));
  expect(response.status).toBe(200);
  expect(mails().slice(before)).toEqual(["su-newcomer@example.invalid"]);
});

it("takes a person's address off the list when they delete their account", async () => {
  await f.db.insert(users).values({ id: "su-leaver", name: "Leaver", email: "su-leaver@example.invalid", emailVerified: true });
  await f.admin.query("insert into signup_allowlist(email, added_by) values ('su-leaver@example.invalid','test')");
  await deleteMyAccount(f.db, "su-leaver", new Date(), { confirm: "DELETE" }, null);
  expect((await f.admin.query("select 1 from signup_allowlist where email = 'su-leaver@example.invalid'")).rows).toEqual([]);
  expect((await f.admin.query("select count(*)::int as n from signup_allowlist where email <> 'su-leaver@example.invalid'")).rows[0].n).toBeGreaterThan(0);
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "enabled");
  expect(await maySignUp(f.db, "su-leaver@example.invalid")).toBe(false);
});

it("is off unless the switch says enabled", async () => {
  vi.stubEnv("HARVEST_SIGNUP_BY_INVITATION", "");
  expect(await maySignUp(f.db, "anyone@example.invalid")).toBe(true);
  const sent = mails().length;
  expect((await ask("anyone@example.invalid")).status).toBe(200);
  expect(mails().length).toBe(sent + 1);
  // The script is the one way onto the list.
  expect(await readFile("scripts/signup-list.ts", "utf8")).toContain("app.signup_check");
});
