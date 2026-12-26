import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { withUser } from "../../src/server/tenancy";
import { staffSession } from "../../src/server/platform/staff-session";
import { linkHash, teamAccept, teamInvite, teamList, teamRemove, teamReset, teamRevokeInvitation, teamSetRole } from "../../src/server/platform/team";
import { passSecondCheck } from "../staff-check";
import { deleteMyAccount } from "../../src/server/account-deletion";

// The rules of the team itself. The second check is stubbed to passed here; platform-second-check.test.ts tests it.
const people = ["tm-owner", "tm-owner2", "tm-admin", "tm-new", "tm-other", "tm-unverified"];
let f: Awaited<ReturnType<typeof testDatabase>>;
const q = (query: string, values?: unknown[]) => f.admin.query(query, values);
const as = <T>(user: string, work: () => Promise<T>) => staffSession.run(`s-${user}`, work);
const me = (user: string) => ({ userId: user, sessionId: `s-${user}` });
const token = (path: string) => path.split("=")[1]!;
const role = async (user: string) => (await q("select public.platform_staff_role($1) r", [user])).rows[0].r as string | null;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values(people.map(id => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: id !== "tm-unverified" })));
  for (const user of people) await q("insert into sessions(id, token, user_id, expires_at, created_at, updated_at) values ($1, $1, $2, now() + interval '1 day', now(), now())", [`s-${user}`, user]);
  await q("select public.platform_staff_grant('tm-owner', 'owner', 'ops')");
  await q("select public.platform_staff_grant('tm-admin', 'admin', 'ops')");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("lets only an owner see or change the team", async () => {
  for (const work of <(() => Promise<unknown>)[]>[() => teamList(f.db, "tm-admin"), () => teamInvite(f.db, "tm-admin", { email: "x@example.invalid", role: "helper" }), () => teamRemove(f.db, "tm-admin", "tm-owner"), () => teamReset(f.db, "tm-admin", "tm-owner")])
    await expect(as("tm-admin", work)).rejects.toMatchObject({ cause: { message: "not staff" } });
  const list = await as("tm-owner", () => teamList(f.db, "tm-owner"));
  expect(list.members.map(m => [m.userId, m.role])).toEqual([["tm-owner", "owner"], ["tm-admin", "admin"]]);
});

it("invites by a link that works once, for that verified address only, and stores no token", async () => {
  const made = await as("tm-owner", () => teamInvite(f.db, "tm-owner", { email: "TM-New@example.invalid", role: "helper" }));
  expect(made.path).toMatch(/^\/platform\/join\?invite=[A-Za-z0-9_-]{43}$/);
  await q("select set_config('app.platform_staff','on',false)");
  expect((await q("select token_hash from platform_invitations")).rows).toEqual([{ token_hash: linkHash(token(made.path)) }]);
  await expect(teamAccept(f.db, me("tm-other"), token(made.path))).rejects.toMatchObject({ status: 404 });
  await expect(teamAccept(f.db, me("tm-new"), "not-the-token-at-all-000000")).rejects.toMatchObject({ status: 404 });
  await expect(teamAccept(f.db, me("tm-new"), token(made.path))).resolves.toEqual({ role: "helper" });
  await expect(teamAccept(f.db, me("tm-new"), token(made.path))).rejects.toMatchObject({ status: 404 });
  const unverified = await as("tm-owner", () => teamInvite(f.db, "tm-owner", { email: "tm-unverified@example.invalid", role: "helper" }));
  await expect(teamAccept(f.db, me("tm-unverified"), token(unverified.path))).rejects.toMatchObject({ status: 404 });
  // Taken back, or older than seven days: nothing.
  const gone = await as("tm-owner", () => teamInvite(f.db, "tm-owner", { email: "tm-other@example.invalid", role: "admin" }));
  await as("tm-owner", () => teamRevokeInvitation(f.db, "tm-owner", gone.id));
  await expect(teamAccept(f.db, me("tm-other"), token(gone.path))).rejects.toMatchObject({ status: 404 });
  const late = await as("tm-owner", () => teamInvite(f.db, "tm-owner", { email: "tm-other@example.invalid", role: "admin" }));
  await q("select set_config('app.platform_staff','on',false)");
  await q("update platform_invitations set expires_at = now() - interval '1 second' where id = $1", [late.id]);
  await expect(teamAccept(f.db, me("tm-other"), token(late.path))).rejects.toMatchObject({ status: 404 });
});

it("changes, resets and removes others but never oneself, and resets no owner", async () => {
  for (const work of <(() => Promise<unknown>)[]>[() => teamSetRole(f.db, "tm-owner", "tm-owner", { role: "admin" }), () => teamRemove(f.db, "tm-owner", "tm-owner"), () => teamReset(f.db, "tm-owner", "tm-owner")])
    await expect(as("tm-owner", work)).rejects.toMatchObject({ cause: { message: "not staff" } });
  await expect(as("tm-owner", () => teamSetRole(f.db, "tm-owner", "tm-new", { role: "admin" }))).resolves.toEqual({ changed: true });
  const reset = await as("tm-owner", () => teamReset(f.db, "tm-owner", "tm-new"));
  expect(reset.path).toMatch(/^\/platform\/check\?setup=/);
  expect((await q("select count(*)::int n from sessions where user_id='tm-new'")).rows[0].n).toBe(0);
  // After a reset, a new sign-in alone does not set up: the owner's link is needed.
  await q("insert into sessions(id, token, user_id, expires_at, created_at, updated_at) values ('s-tm-new', 'again', 'tm-new', now() + interval '1 day', now(), now())");
  const enrol = (hash: string | null) => as("tm-new", () => withUser(f.db, "tm-new", tx => tx.execute(sql`select public.platform_check_enrol('authenticator', null, null, null, null, 'sealed', 1,
    array['a','b','c','d','e','f','g','h','i','j'], ${hash})`)));
  await expect(enrol(null)).rejects.toMatchObject({ cause: { message: "setup link required" } });
  await expect(enrol(linkHash("another"))).rejects.toMatchObject({ cause: { message: "setup link required" } });
  await expect(enrol(linkHash(token(reset.path)))).resolves.toBeTruthy();
  await q("select public.platform_staff_grant('tm-owner2', 'owner', 'ops')");
  await expect(as("tm-owner", () => teamReset(f.db, "tm-owner", "tm-owner2"))).rejects.toMatchObject({ status: 404 });
  await expect(as("tm-owner", () => teamRemove(f.db, "tm-owner", "tm-new"))).resolves.toEqual({ removed: true });
  expect(await role("tm-new")).toBeNull();
});

it("never leaves the team without an owner, also when two owners act at once or an account goes", async () => {
  const both = await Promise.allSettled([as("tm-owner", () => teamRemove(f.db, "tm-owner", "tm-owner2")), as("tm-owner2", () => teamRemove(f.db, "tm-owner2", "tm-owner"))]);
  expect(both.map(r => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const left = (await role("tm-owner")) ? "tm-owner" : "tm-owner2";
  await expect(q("select public.platform_staff_revoke($1, 'ops')", [left])).rejects.toThrow("last owner");
  await expect(q("select public.platform_staff_grant($1, 'admin', 'ops')", [left])).rejects.toThrow("last owner");
  await expect(q("delete from users where id = $1", [left])).rejects.toThrow("last owner");
  expect(await role(left)).toBe("owner");
  await expect(deleteMyAccount(f.db, left, new Date(), { confirm: "DELETE" }, null)).rejects.toMatchObject({ status: 409, details: { code: "LAST_TEAM_OWNER" } });
  // With a second owner, the first may go.
  await q("select public.platform_staff_grant('tm-admin', 'owner', 'ops')");
  await as(left, () => teamInvite(f.db, left, { email: "someone@example.invalid", role: "helper" }));
  await expect(q("select public.platform_staff_revoke($1, 'ops')", [left])).resolves.toBeTruthy();
  await q("select set_config('app.platform_staff','on',false)");
  expect((await q("select count(*)::int n from platform_invitations where invited_by = $1", [left])).rows[0].n).toBe(0);
});
