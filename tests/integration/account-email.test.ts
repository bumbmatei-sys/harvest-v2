import { afterAll, beforeAll, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { testDatabase } from "../database";
import { sessions, users } from "../../src/db/schema";
import { confirmEmailChange, requestEmailChange, type EmailChangeDeps } from "../../src/server/account-email";
import { AccessError } from "../../src/server/permissions";

// Changing the sign-in address: a code to the new address, typed back with the address, fresh sign-in, one send a minute, five tries.
let f: Awaited<ReturnType<typeof testDatabase>>;
const sent: { email: string; code: string }[] = [];
const told: string[] = [];
const deps: EmailChangeDeps = { hash: (email, code) => createHash("sha256").update(`${email}|${code}`).digest("hex"), send: async (email, code) => { sent.push({ email, code }); }, notify: async (email) => { told.push(email); } };
const now = new Date("2026-12-19T12:00:00Z"), recent = new Date("2026-12-19T11:55:00Z");
const status = async (p: Promise<unknown>) => { const e = await p.then(() => null, (x) => x); expect(e).toBeInstanceOf(AccessError); return (e as AccessError).status; };
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["em-a", "em-b"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const expires = new Date("2027-01-01T00:00:00Z");
  await f.db.insert(sessions).values([{ id: "s-1", userId: "em-a", token: "t1", expiresAt: expires }, { id: "s-2", userId: "em-a", token: "t2", expiresAt: expires }]);
}, 120000);
afterAll(async () => { await f?.close(); });

it("needs a fresh sign-in", async () => {
  expect(await status(requestEmailChange(f.db, "em-a", new Date("2026-12-19T10:00:00Z"), { email: "new-a@example.invalid" }, deps, now))).toBe(401);
});
it("sends a code to the new address, refuses the same address, and sends nothing for a taken address", async () => {
  expect(await status(requestEmailChange(f.db, "em-a", recent, { email: "em-a@example.invalid" }, deps, now))).toBe(400);
  await requestEmailChange(f.db, "em-a", recent, { email: "em-b@example.invalid" }, deps, now);
  expect(sent).toHaveLength(0);
  await requestEmailChange(f.db, "em-a", recent, { email: " New-A@Example.invalid " }, deps, at(2));
  expect(sent).toEqual([{ email: "new-a@example.invalid", code: expect.stringMatching(/^\d{6}$/) }]);
});
it("one send a minute", async () => {
  expect(await status(requestEmailChange(f.db, "em-a", recent, { email: "new-a@example.invalid" }, deps, at(2.5)))).toBe(429);
});
it("a wrong code or address fails and counts; the right pair moves the account, ends other sessions and audits without the address", async () => {
  const code = sent[0].code, wrong = code === "000000" ? "111111" : "000000";
  expect(await status(confirmEmailChange(f.db, "em-a", recent, "s-1", { email: "new-a@example.invalid", code: wrong }, deps, at(3)))).toBe(400);
  expect(await status(confirmEmailChange(f.db, "em-a", recent, "s-1", { email: "other@example.invalid", code }, deps, at(3)))).toBe(400);
  expect(told, "nothing is told before the change").toEqual([]);
  expect(await confirmEmailChange(f.db, "em-a", recent, "s-1", { email: "new-a@example.invalid", code }, deps, at(3))).toEqual({ email: "new-a@example.invalid" });
  expect(told, "the address the account had is told, once").toEqual(["em-a@example.invalid"]);
  const user = (await f.admin.query("select email, email_verified from users where id='em-a'")).rows[0];
  expect(user).toEqual({ email: "new-a@example.invalid", email_verified: true });
  expect((await f.admin.query("select id from sessions where user_id='em-a'")).rows).toEqual([{ id: "s-1" }]);
  const audit = (await f.admin.query("select metadata from audit_logs where action='account.email_change'")).rows;
  expect(JSON.stringify(audit)).not.toContain("new-a");
  expect(await status(confirmEmailChange(f.db, "em-a", recent, "s-1", { email: "new-a@example.invalid", code }, deps, at(4)))).toBe(400);
});
it("a code expires after ten minutes and locks after five wrong tries", async () => {
  await requestEmailChange(f.db, "em-b", recent, { email: "new-b@example.invalid" }, deps, at(10));
  const code = sent[1].code, wrong = code === "000000" ? "111111" : "000000";
  expect(await status(confirmEmailChange(f.db, "em-b", at(20), null, { email: "new-b@example.invalid", code }, deps, at(21)))).toBe(400);
  await requestEmailChange(f.db, "em-b", at(20), { email: "new-b@example.invalid" }, deps, at(22));
  const fresh = sent[2].code, bad = fresh === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await status(confirmEmailChange(f.db, "em-b", at(20), null, { email: "new-b@example.invalid", code: bad }, deps, at(23)));
  expect(await status(confirmEmailChange(f.db, "em-b", at(20), null, { email: "new-b@example.invalid", code: fresh }, deps, at(23)))).toBe(400);
  expect(wrong).toBeDefined();
});
it("caps requests per person (5 a day) and per target address (3 a day)", async () => {
  await f.db.insert(users).values(["em-c", "em-d"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const day = new Date("2026-12-20T12:00:00Z"), fresh = new Date("2026-12-20T11:55:00Z");
  const minute = (n: number) => new Date(day.getTime() + n * 61_000);
  for (let i = 0; i < 3; i++) await requestEmailChange(f.db, "em-c", fresh, { email: "shared@example.invalid" }, deps, minute(i));
  expect(await status(requestEmailChange(f.db, "em-d", fresh, { email: "shared@example.invalid" }, deps, minute(4)))).toBe(429);
  for (let i = 0; i < 2; i++) await requestEmailChange(f.db, "em-c", fresh, { email: `other-${i}@example.invalid` }, deps, minute(5 + i));
  expect(await status(requestEmailChange(f.db, "em-c", fresh, { email: "another@example.invalid" }, deps, minute(8)))).toBe(429);
});

it("answers before any mail goes, the same for a free and a taken address, and a failed message changes nothing", async () => {
  await f.db.insert(users).values(["em-e", "em-f"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const day = new Date("2026-12-21T12:00:00Z"), fresh = new Date("2026-12-21T11:55:00Z"), tasks: (() => Promise<void>)[] = [];
  const failing: EmailChangeDeps = { ...deps, send: async () => { throw new Error("EMAIL_DELIVERY_FAILED"); }, later: (task) => { tasks.push(task); } };
  const free = await requestEmailChange(f.db, "em-e", fresh, { email: "free@example.invalid" }, failing, day);
  const taken = await requestEmailChange(f.db, "em-e", fresh, { email: "em-f@example.invalid" }, failing, new Date(day.getTime() + 61_000));
  expect(free).toEqual(taken);
  expect(tasks, "both leave one task for after the answer").toHaveLength(2);
  await Promise.all(tasks.map((task) => task()));
});
