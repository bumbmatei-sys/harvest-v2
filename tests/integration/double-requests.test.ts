import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Database } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { users } from "../../src/db/schema";
import { inviteMember } from "../../src/server/access";
import { confirmBooking, holdBooking } from "../../src/server/booking/public";
import { signBooking } from "../../src/server/booking/link";
import { createKind, saveMySettings } from "../../src/server/booking/team";
import { createCatalogItem, enrolInCatalogItem, setCatalogState } from "../../src/server/free-catalog";
import { getBioPage } from "../../src/server/link-in-bio";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { testDatabase } from "../database";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

// The same thing asked twice at once (handoff bugs 10 to 13), on a pool of many connections: the fixture's single connection would take the
// requests one after the other. A gate in the database stops both at the same step, so each case meets its collision every time.
vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-double-requests-secret-0123456789";

const key = "ab".repeat(32), handle = "grace-double";
const owner = "dbl-owner", admin = "dbl-admin", second = "dbl-second", learner = "dbl-learner";
const mail = (id: string) => `${id}@example.invalid`;
let f: Awaited<ReturnType<typeof testDatabase>>, wide: Pool, db: Database, tenant: string, kind: string;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  vi.stubEnv("HARVEST_BOOKING", "synthetic"); vi.stubEnv("HARVEST_BOOKING_TEST_KEY", key); vi.stubEnv("HARVEST_BOOKING_MAIL", "synthetic");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000"); vi.stubEnv("HARVEST_LINK_IN_BIO", "1");
  wide = new Pool({ connectionString: f.appURL, max: 10 });
  db = drizzle(wide, { schema }) as unknown as Database;
  await f.db.insert(users).values([owner, admin, second, learner].map((id) => ({ id, name: id, email: mail(id), emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Grace Church", "church")).tenantId;
  await putMember(f.db, owner, tenant, mail(admin), "admin");
  await f.admin.query("insert into bio_pages(tenant_id,handle,status,draft,published,published_at,created_by) values($1,$2,'published','{}'::jsonb,'{}'::jsonb,now(),$3)", [tenant, handle, owner]);
  await saveMySettings(f.db, owner, tenant, { offered: true, timeZone: "UTC", hours: [0, 1, 2, 3, 4, 5, 6].map(() => [{ from: "09:00", to: "12:00" }]), hideBusy: true,
    videoProvider: null, videoLink: null, waitingRoomSeen: false });
  kind = (await createKind(f.db, owner, tenant, { name: "Talk", minutes: 30, place: "in_person", address: "12 Garden Street", directions: "", breakMinutes: 0, noticeHours: 0, maxPerDay: 4,
    emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true })).id;
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await wide?.end(); await f?.close(); });

/** Runs `run` while a trigger holds inserts into `table`: all of them, or only the first one to arrive. `release` lets the held ones go. */
async function gated<T>(table: string, firstOnly: boolean, run: (waiting: (count: number) => Promise<void>, release: () => Promise<unknown>) => Promise<T>) {
  const holder: PoolClient = await f.admin.connect();
  const waiting = async (count: number) => {
    await expect.poll(async () => (await holder.query("select count(*)::int n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).rows[0].n,
      { timeout: 10_000 }).toBeGreaterThanOrEqual(count);
  };
  await holder.query(`create sequence public.test_gate_seq; grant usage on sequence public.test_gate_seq to public;
    create function public.test_gate() returns trigger language plpgsql as $$ begin
      if nextval('public.test_gate_seq') = 1 or not ${firstOnly} then perform pg_advisory_xact_lock_shared(7, 7); end if;
      return new; end $$;
    create trigger zz_test_gate before insert on public.${table} for each row execute function public.test_gate()`);
  await holder.query("select pg_advisory_lock(7, 7)");
  let held = true;
  const release = async () => { if (held) { held = false; await holder.query("select pg_advisory_unlock(7, 7)"); } };
  try {
    return await run(waiting, release);
  } finally {
    await release();
    await holder.query(`drop trigger zz_test_gate on public.${table}; drop function public.test_gate(); drop sequence public.test_gate_seq`);
    holder.release();
  }
}
/** Both at once: waits until each is held up (by the gate or behind the other), then lets them go. */
const atOnce = <T>(table: string, calls: (() => Promise<T>)[]) => gated(table, false, async (waiting, release) => {
  const running = Promise.allSettled(calls.map((call) => call()));
  await waiting(calls.length);
  await release();
  return running;
});
const values = <T>(results: PromiseSettledResult<T>[]) => results.map((r) => { if (r.status === "rejected") throw r.reason; return r.value; });

it("the same booking request twice at once answers both, mails one code, and that code works", async () => {
  const startsAt = `${new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)}T09:00:00.000Z`;
  const codes: string[] = [];
  const request = { kind, startsAt, timeZone: "UTC", name: "Maya Reed", email: "guest@example.invalid", phone: null, note: "Synthetic", requestId: crypto.randomUUID(),
    proof: signBooking(Buffer.from(key, "hex"), "proof", handle, Date.now() - 5_000) };
  const press = () => holdBooking(db, handle, request, "dbl-visitor", null, async (m) => { codes.push(m.code); });
  const [first, again] = values(await atOnce("otp_cooldowns", [press, press]));
  expect([first.outcome, again.outcome]).toEqual(["held", "held"]);
  expect(codes).toHaveLength(1);
  if (first.outcome !== "held") throw new Error("no hold");
  expect(again).toEqual(first);
  await expect(confirmBooking(db, handle, { hold: first.hold, code: codes[0] })).resolves.toMatchObject({ outcome: "booked" });
});

const attempt = (daysAhead: number, email: string) => ({ kind, startsAt: `${new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10)}T10:00:00.000Z`, timeZone: "UTC", name: "Maya Reed",
  email, phone: null, note: null, requestId: crypto.randomUUID(), proof: signBooking(Buffer.from(key, "hex"), "proof", handle, Date.now() - 5_000) });
/** A mail that stays on its way until the test says how it ended. */
function slowMail() {
  const codes: string[] = [];
  let end!: (error?: Error) => void, started!: () => void;
  const sending = new Promise<void>((resolve) => { started = resolve; });
  const gate = new Promise<void>((resolve, reject) => { end = (error) => error ? reject(error) : resolve(); });
  return { codes, sending, end, send: async (m: { code: string }) => { codes.push(m.code); started(); await gate; } };
}
const unsettled = (press: Promise<unknown>) => Promise.race([press.then(() => false, () => false), new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1_000))]);

it("a second press during a slow mail waits for it and answers the same, and asking again afterwards keeps the one-a-minute limit", async () => {
  const request = attempt(4, "slow@example.invalid"), slow = slowMail();
  const press = () => holdBooking(db, handle, request, "dbl-slow", null, slow.send);
  const first = press();
  await slow.sending;
  const again = press();
  expect(await unsettled(again)).toBe(true);
  slow.end();
  const answer = await first;
  await expect(again).resolves.toEqual(answer);
  expect(slow.codes).toHaveLength(1);
  await expect(press()).rejects.toMatchObject({ status: 429 });
  if (answer.outcome !== "held") throw new Error("no hold");
  await expect(confirmBooking(db, handle, { hold: answer.hold, code: slow.codes[0] })).resolves.toMatchObject({ outcome: "booked" });
});

it("a mail that fails is not reported as sent to a second press, and can be asked for again after the minute", async () => {
  const request = attempt(5, "failed@example.invalid"), slow = slowMail();
  const press = (send: Parameters<typeof holdBooking>[5] = slow.send) => holdBooking(db, handle, request, "dbl-failed", null, send);
  const first = press();
  await slow.sending;
  const again = press();
  expect(await unsettled(again)).toBe(true);
  const outcomes = Promise.allSettled([first, again]);
  slow.end(new Error("mail down"));
  expect(await outcomes).toMatchObject([{ status: "rejected", reason: { message: "mail down" } }, { status: "rejected", reason: { status: 400 } }]);
  expect(slow.codes).toHaveLength(1);
  await expect(press()).rejects.toMatchObject({ status: 429 });
  await f.admin.query("delete from otp_cooldowns where email like 'booking:%'");
  const codes: string[] = [];
  const held = await press(async (m) => { codes.push(m.code); });
  if (held.outcome !== "held") throw new Error("no hold");
  await expect(confirmBooking(db, handle, { hold: held.hold, code: codes[0] })).resolves.toMatchObject({ outcome: "booked" });
});

it("a press already waiting when the first mail fails sends nothing and reports no success", async () => {
  const request = attempt(6, "waiting@example.invalid");
  let sends = 0;
  const press = () => holdBooking(db, handle, request, "dbl-waiting", null, async () => { sends++; throw new Error("mail down"); });
  expect((await atOnce("otp_cooldowns", [press, press])).map((r) => r.status)).toEqual(["rejected", "rejected"]);
  expect(sends).toBe(1);
});

it("sends no code for a hold that ran out before its code was stored, and charges no mail for it", async () => {
  await f.admin.query("delete from otp_cooldowns");
  await f.admin.query(`create function public.test_expire() returns trigger language plpgsql security definer as $$ begin
      update public.bookings set hold_expires_at = clock_timestamp() - interval '1 second' where status = 'held'; return new; end $$;
    create trigger zz_test_expire before insert on public.otp_cooldowns for each row execute function public.test_expire()`);
  const request = attempt(7, "expired@example.invalid"), codes: string[] = [];
  const press = () => holdBooking(db, handle, request, "dbl-expired", null, async (m) => { codes.push(m.code); });
  try {
    await expect(press()).rejects.toMatchObject({ status: 400 });
  } finally {
    await f.admin.query("drop trigger zz_test_expire on public.otp_cooldowns; drop function public.test_expire()");
  }
  expect(codes).toEqual([]);
  expect((await f.admin.query("select count(*)::int n from otp_cooldowns")).rows[0].n).toBe(0);
  const held = await press();
  if (held.outcome !== "held") throw new Error("no hold");
  await expect(confirmBooking(db, handle, { hold: held.hold, code: codes[0] })).resolves.toMatchObject({ outcome: "booked" });
});

it("two admins inviting one address at once both succeed and leave one pending invitation", async () => {
  const invite = (actor: string) => () => inviteMember(db, actor, tenant, { email: "new.person@example.invalid", role: "member" });
  const made = values(await atOnce("workspace_invitations", [invite(owner), invite(admin)]));
  const { rows } = await f.admin.query("select id, status from workspace_invitations where tenant_id=$1 and email='new.person@example.invalid'", [tenant]);
  expect(rows.map((r) => r.status).toSorted()).toEqual(["pending", "revoked"]);
  expect(made.map((m) => m.id).toSorted()).toEqual(rows.map((r) => r.id).toSorted());
});

it("a double tap on a free course answers both, whichever tap started first", async () => {
  const draft = await createCatalogItem(f.db, owner, tenant, { kind: "course", slug: "double-tap", title: "Free course", visibility: "unlisted",
    lessons: [{ title: "Lesson", body: { type: "doc", content: [{ type: "paragraph" }] }, published: true }] });
  await setCatalogState(f.db, owner, tenant, draft.id, { version: 1, state: "published" });
  // The first tap stops just before its insert; the second, begun later, enrols; then the first goes on.
  const early = await gated("catalog_enrolments", true, async (waiting, release) => {
    const running = Promise.allSettled([enrolInCatalogItem(db, learner, "double-tap")]);
    await waiting(1);
    await expect(enrolInCatalogItem(db, learner, "double-tap")).resolves.toEqual({ enrolled: true });
    await release();
    return running;
  });
  expect(values(early)).toEqual([{ enrolled: true }]);
  expect((await f.admin.query("select count(*)::int n from entitlements where catalog_item_id=$1", [draft.id])).rows[0].n).toBe(1);
  await expect(enrolInCatalogItem(db, learner, "no-such-course")).rejects.toMatchObject({ status: 404 });
});

it("two ministries with one name opening link in bio at once both get a page", async () => {
  const made = [];
  for (const user of [admin, second]) made.push({ user, tenant: (await createLegacyWorkspace(f.db, user, "Same Name Church", "church")).tenantId });
  const pages = values(await atOnce("bio_pages", made.map(({ user, tenant: own }) => () => getBioPage(db, user, own))));
  expect(new Set(pages.map((page) => page.handle)).size).toBe(2);
});
