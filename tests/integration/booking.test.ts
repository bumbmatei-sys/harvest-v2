import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { bookingClosed, bookingOffer, bookingSlots, cancelByLink, confirmBooking, holdBooking, manageBooking, manageSlots, moveByLink } from "../../src/server/booking/public";
import { claimBookingMails, settleBookingMail } from "../../src/server/booking/mail";
import { sendBookingMails } from "../../src/server/booking/send";
import { addressHash, signBooking } from "../../src/server/booking/link";
import { markBookingAddress } from "../../src/server/booking/account";
import { eraseContact } from "../../src/server/contacts";
import { exportMeetings } from "../../src/server/ministry-exports";
import { mergeContacts } from "../../src/server/crm-merge";
import { bookingOverview, changeHost, createKind, getBooking, listBookings, saveMySettings } from "../../src/server/booking/team";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// Book a meeting, against the database: restricted migration owner, synthetic people only. The functions the app may call, through the services below:
// booking_public (offer, slots), booking_attempted, booking_hold, booking_release and booking_code_set (hold), booking_held and booking_confirm (confirm), booking_read and
// booking_change (the signed link), booking_mail_claim and booking_mail_settle (mails).
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, kind: string, day: string;
const owner = "book-owner", member = "book-member", visitor = "book-visitor", other = "book-other", key = "ab".repeat(32), handle = "grace-book";
const everyDay = [0, 1, 2, 3, 4, 5, 6].map(() => [{ from: "09:00", to: "12:00" }]);
const mail = (id: string) => `${id}@example.invalid`;
const proof = () => signBooking(Buffer.from(key, "hex"), "proof", handle, Date.now() - 5_000);
const slots = async () => (await bookingSlots(f.db, handle, { kind, from: day, days: 1, timeZone: "UTC" })).slots;
const codes = new Map<string, string>();
const send = async (m: { to: string; code: string }) => { codes.set(m.to, m.code); };
const hold = async (startsAt: string, email: string, user: string | null = null, requestId = crypto.randomUUID()) => {
  await f.admin.query("delete from otp_cooldowns");
  await f.admin.query("delete from rate_limits where key like 'booking:%'");
  return holdBooking(f.db, handle, { kind, startsAt, timeZone: "UTC", name: "Maya Reed", email, phone: null, note: "Synthetic note", requestId, proof: proof() }, "test-visitor", user, send);
};

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  vi.stubEnv("HARVEST_BOOKING", "synthetic"); vi.stubEnv("HARVEST_BOOKING_TEST_KEY", key); vi.stubEnv("HARVEST_BOOKING_MAIL", "synthetic"); vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  await f.db.insert(users).values([owner, member, visitor, other].map((id) => ({ id, name: id === member ? "Daniel Park" : id, email: mail(id), emailVerified: true })));
  tenant = (await createWorkspace(f.db, owner, "Grace Church", "church")).tenantId;
  await putMember(f.db, owner, tenant, mail(member), "viewer");
  await f.admin.query("insert into bio_pages(tenant_id,handle,status,draft,published,published_at,created_by) values($1,$2,'published','{}'::jsonb,'{}'::jsonb,now(),$3)", [tenant, handle, owner]);
  await saveMySettings(f.db, member, tenant, { offered: true, timeZone: "UTC", hours: everyDay, hideBusy: true, videoProvider: null, videoLink: null, waitingRoomSeen: false });
  kind = (await createKind(f.db, member, tenant, { name: "Talk and pray", minutes: 30, place: "in_person", address: "12 Garden Street", directions: "", breakMinutes: 0, noticeHours: 0, maxPerDay: 4,
    emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true })).id;
  day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
}, 180_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it("offers only a member who said yes, and free times only", async () => {
  const offer = await bookingOffer(f.db, handle);
  expect(offer.hosts.map((h) => h.name)).toEqual(["Daniel Park"]);
  expect(JSON.stringify(offer)).not.toContain(member);
  expect((await slots()).length).toBe(6);
  await expect(bookingOffer(f.db, "nobody-here")).rejects.toMatchObject({ status: 404 });
});

it("gives one time to one person and books it with the emailed code, without any account", async () => {
  const [first] = await slots();
  const [a, b] = await Promise.all([hold(first, "guest-one@example.invalid"), hold(first, "guest-two@example.invalid")]);
  expect([a.outcome, b.outcome].toSorted()).toEqual(["held", "taken"]);
  const count = async (table: string) => (await f.admin.query(`select count(*)::int n from ${table}`)).rows[0].n as number;
  expect([await count("contacts"), await slots().then((s) => s.includes(first))]).toEqual([0, false]);
  const winner = a.outcome === "held" ? { held: a, email: "guest-one@example.invalid" } : { held: b as typeof a, email: "guest-two@example.invalid" };
  if (winner.held.outcome !== "held") throw new Error("no hold");
  // Neither the address nor the code is kept readable.
  expect((await exportMeetings(f.db, owner, tenant)).rows).toBe(0);
  expect(JSON.stringify((await f.admin.query("select * from bookings")).rows)).not.toMatch(new RegExp(`${winner.email}|${codes.get(winner.email)}`));
  const accounts = await count("users"), code = codes.get(winner.email)!, wrong = code === "000000" ? "000001" : "000000";
  const confirm = (typed: string) => confirmBooking(f.db, handle, { hold: (winner.held as { hold: string }).hold, code: typed });
  expect(await confirm(wrong)).toEqual({ outcome: "wrong_code" });
  expect(await confirm(code)).toMatchObject({ outcome: "booked", booking: { hostName: "Daniel Park", email: winner.email, join: null } });
  expect((await exportMeetings(f.db, owner, tenant)).body).toContain(winner.email);
  await expect(exportMeetings(f.db, member, tenant)).rejects.toMatchObject({ status: 403 });
  // A second press is the same booking.
  expect(await confirm(code)).toMatchObject({ outcome: "booked" });
  expect([await count("users"), await count("sessions"), await count("bookings"), await count("contacts")]).toEqual([accounts, 0, 1, 1]);
  expect((await f.admin.query("select kind from contact_source_events")).rows).toEqual([{ kind: "booking" }]);
  expect((await f.admin.query("select kind from contact_first_sources")).rows).toEqual([{ kind: "booking" }]);
});

it("ends a hold after five wrong codes, limits code mail per address, and says the open limit only once the address is proven", async () => {
  const free = await slots(), guest = "guest-many@example.invalid";
  const held = await hold(free[0], guest);
  if (held.outcome !== "held") throw new Error(held.outcome);
  const wrong = codes.get(guest) === "000000" ? "000001" : "000000";
  const answers = [];
  for (let i = 0; i < 5; i++) answers.push((await confirmBooking(f.db, handle, { hold: held.hold, code: wrong })).outcome);
  expect(answers).toEqual(["wrong_code", "wrong_code", "wrong_code", "wrong_code", "expired"]);
  expect(await slots()).toContain(free[0]);
  // A second code within a minute is refused.
  await hold(free[0], guest);
  await expect(holdBooking(f.db, handle, { kind, startsAt: free[1], timeZone: "UTC", name: "Maya", email: guest, phone: null, note: null, requestId: crypto.randomUUID(), proof: proof() }, "test-visitor", null, send)).rejects.toMatchObject({ status: 429 });
  const book = async (at: string) => { const h = await hold(at, guest); return h.outcome === "held" ? confirmBooking(f.db, handle, { hold: h.hold, code: codes.get(guest)! }) : h; };
  const later = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
  const times = (await bookingSlots(f.db, handle, { kind, from: later, days: 1, timeZone: "UTC" })).slots;
  for (let i = 0; i < 3; i++) expect((await book(times[i])).outcome).toBe("booked");
  expect(await book(times[3])).toEqual({ outcome: "limit", ministry: "Grace Church" });
});

it("books at once for someone signed in, moves by the signed link and stops the old one, then cancels", async () => {
  day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const free = await slots(), done = await hold(free[0], mail(visitor), visitor);
  if (done.outcome !== "booked") throw new Error(done.outcome);
  const token = done.booking.manage.slice("/booking/".length);
  expect((await manageBooking(f.db, token)).state).toBe("booked");
  await expect(manageBooking(f.db, token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"))).rejects.toMatchObject({ status: 404 });
  const later = (await manageSlots(f.db, token, { from: day, days: 1, timeZone: "UTC" })).slots.at(-1)!;
  const moved = await moveByLink(f.db, token, { startsAt: later });
  if (!("booking" in moved)) throw new Error("not moved");
  await expect(manageBooking(f.db, token)).rejects.toMatchObject({ status: 404 });
  const next = moved.booking.manage.slice("/booking/".length);
  expect(await cancelByLink(f.db, next)).toEqual({ outcome: "cancelled" });
  expect((await manageBooking(f.db, next)).state).toBe("cancelled");
  expect(await slots()).toContain(later);
});

it("refuses an overlap in the database itself, breaks included", async () => {
  const insert = (at: string) => f.admin.query(`insert into bookings(tenant_id,host_user_id,kind_name,minutes,place,break_minutes,address_hash,name,starts_at,ends_at,visitor_zone,status,request_id)
    values($1,$2,'x',30,'phone',15,'h','n',$3::timestamptz,$3::timestamptz + interval '30 minutes','UTC','booked',gen_random_uuid())`, [tenant, member, at]);
  await insert("2028-01-01T10:00:00Z");
  await expect(insert("2028-01-01T10:40:00Z")).rejects.toMatchObject({ code: "23P01" });
  await insert("2028-01-01T10:45:00Z");
});

it("writes each mail once and claims none for a cancelled meeting but its cancellation", async () => {
  const due = await claimBookingMails(f.db, 50);
  expect(due.every((m) => m.kind === "cancelled" || m.booking.manage.startsWith("/booking/"))).toBe(true);
  expect(due.some((m) => m.to === "member" && m.kind === "team")).toBe(true);
  // The note and the number go to the member only.
  expect(due.filter((m) => m.to === "visitor").every((m) => m.member === null)).toBe(true);
  expect(due.find((m) => m.to === "member" && m.kind === "team")).toMatchObject({ memberTimeZone: "UTC", member: { openPath: expect.stringMatching(/^\/workspaces\/.+booking=/) } });
  expect(await claimBookingMails(f.db, 50)).toEqual([]);
  for (const m of due) await settleBookingMail(f.db, m.id, true);
});

it("shows a member their own bookings, an owner everybody's, and gives a leaver's bookings to the owner", async () => {
  const own = (await listBookings(f.db, member, tenant, "coming")).items;
  expect(own.length).toBeGreaterThan(0);
  expect((await listBookings(f.db, owner, tenant, "coming")).items.length).toBe(own.length);
  expect((await getBooking(f.db, owner, tenant, own[0].id)).note).toBeDefined();
  await f.admin.query("delete from workspace_members where tenant_id=$1 and user_id=$2", [tenant, member]);
  const left = await getBooking(f.db, owner, tenant, own[0].id);
  expect(left.needsHost).toBe(true);
  expect((await bookingOverview(f.db, owner, tenant)).kinds).toEqual([]);
});

it("tells the person about a new member, never about one who only left, and keeps lapsed holds out of the way", async () => {
  const mails = async (id: string) => (await f.admin.query("select kind, to_whom, link_version, sent_at is not null sent from booking_mails where booking_id=$1 order by link_version, kind, to_whom", [id])).rows;
  await f.admin.query("delete from bookings");
  const id = (await f.admin.query(`insert into bookings(tenant_id,host_user_id,kind_name,minutes,place,break_minutes,address_hash,name,email_sealed,starts_at,ends_at,visitor_zone,status,request_id)
    values($1,null,'x',30,'phone',0,'h','n','sealed',now()+interval '5 days',now()+interval '5 days 30 minutes','UTC','booked',gen_random_uuid()) returning id`, [tenant])).rows[0].id as string;
  const give = async (who: string | null) => { await f.admin.query("update booking_mails set sent_at = now()"); await f.admin.query("update bookings set host_user_id=$2 where id=$1", [id, who]); };
  await give(owner);
  await give(null);
  expect((await mails(id)).filter((m) => !m.sent && m.to_whom === "visitor" && m.kind === "moved")).toEqual([]);
  await give(visitor);
  await give(other);
  const after = await mails(id);
  expect(after.filter((m) => m.to_whom === "visitor" && m.kind === "moved").map((m) => [m.link_version, m.sent])).toEqual([[2, true], [3, true], [4, false]]);
  expect(after.filter((m) => m.to_whom === "member" && m.kind === "team")).toHaveLength(1);
  // A hold that ran out does not make a free time look taken to the team.
  await f.admin.query(`insert into bookings(tenant_id,host_user_id,kind_name,minutes,place,break_minutes,address_hash,name,starts_at,ends_at,visitor_zone,status,request_id,hold_expires_at)
    values($1,$2,'x',30,'phone',0,'h2','n',now()+interval '6 days',now()+interval '6 days 30 minutes','UTC','held',gen_random_uuid(),now()-interval '1 minute')`, [tenant, other]);
  await f.admin.query("update bookings set starts_at = now()+interval '6 days', ends_at = now()+interval '6 days 30 minutes' where id=$1", [id]);
});

it("moves a person's meetings with a merge and empties them when the person is erased", async () => {
  const person = async () => (await f.admin.query("insert into contacts(tenant_id,name) values($1,'Synthetic') returning id", [tenant])).rows[0].id as string;
  const kept = await person(), merged = await person();
  await f.admin.query("update bookings set contact_id=$1, note='x'", [merged]);
  await mergeContacts(f.db, owner, tenant, kept, { sourceId: merged, targetVersion: 1, sourceVersion: 1 });
  expect((await f.admin.query("select distinct contact_id from bookings")).rows).toEqual([{ contact_id: kept }]);
  await eraseContact(f.db, owner, tenant, kept);
  expect((await f.admin.query("select name, email_sealed, note, status from bookings")).rows).toEqual([{ name: "", email_sealed: null, note: null, status: "cancelled" }]);
});

it("lets go of the page's own hold by its token, keeps the code when only the time changes, and costs the loser of a race no wait", async () => {
  await f.admin.query("delete from bookings");
  await f.admin.query("update booking_members set offered = true where user_id=$1", [other]);
  await f.admin.query("insert into booking_members(tenant_id,user_id,offered,time_zone,hours,hide_busy) values($1,$2,true,'UTC',$3,true) on conflict do nothing", [tenant, owner, JSON.stringify(everyDay)]);
  kind = (await createKind(f.db, owner, tenant, { name: "Quiet word", minutes: 30, place: "in_person", address: "", directions: "Ring at the side door", breakMinutes: 0, noticeHours: 0, maxPerDay: 4,
    emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true })).id;
  day = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
  // Directions are for someone who has booked.
  expect(JSON.stringify(await bookingOffer(f.db, handle))).not.toContain("side door");
  const free = await slots(), again = (startsAt: string, email: string, previous: string, requestId: string) =>
    holdBooking(f.db, handle, { kind, startsAt, timeZone: "UTC", name: "Maya", email, phone: null, note: null, requestId, previous, proof: proof() }, "test-visitor", null, send);
  // A mistyped address: the same page corrects it and gets its own time back.
  const requestId = crypto.randomUUID(), first = await hold(free[0], "maya@exmaple.invalid", null, requestId);
  if (first.outcome !== "held") throw new Error(first.outcome);
  expect((await hold(free[0], "maya@example.invalid")).outcome).toBe("taken");
  const fixed = await again(free[0], "maya@example.invalid", first.hold, requestId);
  if (fixed.outcome !== "held") throw new Error(fixed.outcome);
  // Address kept, time changed, within a minute: no new code and nothing goes wrong; the first code still confirms.
  const code = codes.get("maya@example.invalid")!;
  const moved = await again(free[2], "maya@example.invalid", fixed.hold, requestId);
  expect(moved.outcome).toBe("held");
  expect((await f.admin.query("select count(*)::int n from bookings")).rows[0].n).toBe(1);
  expect(codes.get("maya@example.invalid")).toBe(code);
  // Somebody else loses the race for that time and can choose again at once.
  await f.admin.query("delete from otp_cooldowns");
  const late = (at: string) => holdBooking(f.db, handle, { kind, startsAt: at, timeZone: "UTC", name: "Jo", email: "jo@example.invalid", phone: null, note: null, requestId: crypto.randomUUID(), proof: proof() }, "other-visitor", null, send);
  expect((await late(free[2])).outcome).toBe("taken");
  expect((await late(free[3])).outcome).toBe("held");
  if (moved.outcome !== "held") throw new Error(moved.outcome);
  const done = await confirmBooking(f.db, handle, { hold: moved.hold, code });
  expect(done).toMatchObject({ outcome: "booked", booking: { directions: "Ring at the side door", startsAt: free[2] } });
  // The same request with another time is checked like a new one: outside the free hours is refused, and the hold already there stays.
  await f.admin.query("delete from otp_cooldowns");
  const kept = crypto.randomUUID(), night = `${day}T03:00:00.000Z`, one = await hold(free[5], "ana@example.invalid", null, kept);
  if (one.outcome !== "held") throw new Error(one.outcome);
  expect(await again(night, "ana@example.invalid", one.hold, kept)).toEqual({ outcome: "taken" });
  expect((await f.admin.query("select starts_at from bookings where status='held' and request_id=$1", [kept])).rows.map((r) => (r.starts_at as Date).toISOString())).toEqual([free[5]]);
  // A length sent by hand is refused.
  await expect(holdBooking(f.db, handle, { kind, startsAt: free[4], minutes: 15, timeZone: "UTC", name: "Jo", email: "jo@example.invalid", phone: null, note: null, requestId: crypto.randomUUID(), proof: proof() }, "other-visitor", null, send)).rejects.toThrow();
});

it("tells the member met that a deleted account's meeting is off", async () => {
  await f.admin.query("delete from bookings where status = 'held'");
  await f.admin.query("insert into users(id,name,email,email_verified) values('book-leaver','Leaver','leaver@example.invalid',true)");
  await f.admin.query("update bookings set user_id='book-leaver'");
  await f.db.transaction(async (tx) => { await tx.execute(sql`select set_config('app.user_id', 'book-leaver', true)`); await tx.execute(sql`select public.account_delete('DELETE')`); });
  expect((await f.admin.query("select name, status, user_id from bookings")).rows).toEqual([{ name: "", status: "cancelled", user_id: null }]);
  expect((await f.admin.query("select to_whom from booking_mails where kind='cancelled' and to_whom='member'")).rows).toHaveLength(1);
});

it("downloads what a person booked, and the clean-up erases notes and then bookings", async () => {
  // A meeting booked without an account under this account's address is theirs too.
  await f.admin.query("update bookings set user_id = null, address_hash = $1", [addressHash(Buffer.from(key, "hex"), mail(visitor))]);
  const data = await f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${visitor}, true)`);
    await markBookingAddress(tx, visitor);
    return (await tx.execute<{ d: unknown }>(sql`select public.account_export() as d`)).rows[0].d;
  });
  expect((data as { meetingsBooked?: unknown[]; data?: { meetingsBooked?: unknown[] } }).data?.meetingsBooked ?? (data as { meetingsBooked?: unknown[] }).meetingsBooked).toHaveLength(1);
  await f.admin.query("update bookings set starts_at = now() - interval '40 days', ends_at = now() - interval '40 days' + interval '30 minutes', note = 'x' where id = (select id from bookings limit 1)");
  await f.admin.query("select public.booking_cleanup(30, 12)");
  expect((await f.admin.query("select count(*)::int n from bookings where note is not null and ends_at < now() - interval '30 days'")).rows[0].n).toBe(0);
});

it("sends every due mail once through the drawn mails, tries a failed one again, and says nothing about a cancelled meeting but that it is", async () => {
  await f.admin.query("delete from bookings");
  const got: { to: string; subject: string; text: string; key: string }[] = [];
  const deliver = async (to: string, m: { subject: string; text: string }, o: { idempotencyKey: string }) => { got.push({ to, subject: m.subject, text: m.text, key: o.idempotencyKey }); return { sent: false }; };
  const round = async () => { const from = got.length, done = await sendBookingMails(f.db, 50, deliver); return { done, mails: got.slice(from) }; };
  const dueNow = () => f.admin.query("update booking_mails set send_after = now() where sent_at is null");
  const free = await slots(), done = await hold(free[0], mail(visitor), visitor);
  if (done.outcome !== "booked") throw new Error(done.outcome);
  // The provider is down: nothing is lost, and the next round sends each exactly once.
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sendBookingMails(f.db, 50, async () => { throw new Error(`refused for ${mail(visitor)}`); })).toEqual({ sent: 0, failed: 2 });
  expect(JSON.stringify(logged.mock.calls)).not.toContain(mail(visitor));
  logged.mockRestore();
  const booked = await round();
  expect(booked.mails.map((m) => m.subject).toSorted()).toEqual(["Maya Reed booked a time", "You’re booked with Grace Church"]);
  expect(booked.mails.find((m) => m.to === mail(visitor))!.text).toContain("In person");
  expect((await round()).done).toEqual({ sent: 0, failed: 0 });
  // The day before and the hour before, to the visitor and to the member.
  await dueNow();
  const reminders = (await round()).mails;
  expect(reminders.map((m) => [m.to === mail(visitor), m.subject.replace(/ at .*/, "")]).toSorted()).toEqual(
    [[false, "See you tomorrow"], [false, "Your meeting starts soon"], [true, "See you tomorrow"], [true, "Your meeting starts soon"]]);
  expect(reminders.filter((m) => m.to !== mail(visitor)).every((m) => !m.text.includes("/booking/"))).toBe(true);
  const moved = await moveByLink(f.db, done.booking.manage.slice("/booking/".length), { startsAt: free[2] });
  if (!("booking" in moved)) throw new Error("not moved");
  expect((await round()).mails.filter((m) => m.to === mail(visitor)).map((m) => m.subject)).toEqual(["Your meeting was moved"]);
  await cancelByLink(f.db, moved.booking.manage.slice("/booking/".length));
  await dueNow();
  const after = (await round()).mails;
  expect(after.length).toBeGreaterThan(0);
  expect(new Set(after.map((m) => m.subject))).toEqual(new Set(["Your meeting is cancelled"]));
  expect(new Set(got.map((m) => m.key)).size).toBe(got.length);
  // Switched off, nothing is claimed or sent.
  await hold((await slots())[0], mail(visitor), visitor);
  vi.stubEnv("HARVEST_BOOKING_MAIL", "");
  expect(await sendBookingMails(f.db, 50, deliver)).toEqual({ sent: 0, failed: 0 });
  vi.stubEnv("HARVEST_BOOKING_MAIL", "synthetic"); vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
});

it("lets no guest offer or see meetings, and treats somebody lowered to guest like someone who left", async () => {
  const helper = "book-helper";
  await f.db.insert(users).values({ id: helper, name: "Helper Kim", email: mail(helper), emailVerified: true });
  await putMember(f.db, owner, tenant, mail(helper), "viewer");
  const role = (to: string) => f.admin.query("update workspace_members set role_id=$3 where tenant_id=$1 and user_id=$2", [tenant, helper, to]);
  const settings = { offered: true, timeZone: "UTC", hours: everyDay, hideBusy: true, videoProvider: null, videoLink: null, waitingRoomSeen: false };
  const names = async () => (await bookingOffer(f.db, handle)).hosts.map((h) => h.name);
  await f.admin.query("delete from bookings");
  await saveMySettings(f.db, helper, tenant, settings);
  const mine = (await createKind(f.db, helper, tenant, { name: "A short talk", minutes: 30, place: "in_person", address: "", directions: "", breakMinutes: 0, noticeHours: 0, maxPerDay: 4,
    emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true })).id;
  expect(await names()).toContain("Helper Kim");
  const at = (await bookingSlots(f.db, handle, { kind: mine, from: day, days: 1, timeZone: "UTC" })).slots;
  const take = async (startsAt: string, email: string) => {
    await f.admin.query("delete from otp_cooldowns");
    await f.admin.query("delete from rate_limits where key like 'booking:%'");
    return holdBooking(f.db, handle, { kind: mine, startsAt, timeZone: "UTC", name: "Maya", email, phone: null, note: null, requestId: crypto.randomUUID(), proof: proof() }, "test-visitor", null, send);
  };
  const booked = await take(at[0], "booked@example.invalid"), held = await take(at[1], "held@example.invalid");
  if (booked.outcome !== "held" || held.outcome !== "held") throw new Error("no hold");
  await confirmBooking(f.db, handle, { hold: booked.hold, code: codes.get("booked@example.invalid")! });
  await role("guest");
  expect(await names()).not.toContain("Helper Kim");
  // The meeting waits for an owner; the time only held never becomes one, and nothing new is taken.
  expect((await f.admin.query("select host_user_id, status from bookings")).rows).toEqual([{ host_user_id: null, status: "booked" }]);
  expect(await confirmBooking(f.db, handle, { hold: held.hold, code: codes.get("held@example.invalid")! })).toEqual({ outcome: "expired" });
  expect((await f.admin.query("select count(*)::int n from booking_members where user_id=$1", [helper])).rows[0].n).toBe(0);
  for (const guest of ["guest", "campaign_guest"]) {
    await role(guest);
    await expect(bookingOverview(f.db, helper, tenant)).rejects.toMatchObject({ status: 403 });
    await expect(saveMySettings(f.db, helper, tenant, settings)).rejects.toMatchObject({ status: 403 });
    const [waiting] = (await listBookings(f.db, owner, tenant, "coming")).items;
    await expect(changeHost(f.db, owner, tenant, waiting.id, helper)).rejects.toMatchObject({ status: 404 });
  }
  // A guest's leftover settings and meeting (written any other way) are still never offered or held.
  await f.admin.query("insert into booking_members(tenant_id,user_id,offered,time_zone,hours,hide_busy) values($1,$2,true,'UTC',$3,true)", [tenant, helper, JSON.stringify(everyDay)]);
  const stray = (await f.admin.query("insert into booking_kinds(tenant_id,host_user_id,name,minutes,place,address,directions,break_minutes,notice_hours,max_per_day,active) values($1,$2,'Stray',30,'in_person','','',0,0,4,true) returning id", [tenant, helper])).rows[0].id as string;
  expect(await names()).not.toContain("Helper Kim");
  expect((await f.db.execute<{ r: { outcome: string } }>(sql`select public.booking_hold(${stray}::uuid, ${at[2]}::timestamptz, 'UTC', 'n', 'h', 'e', null, null, gen_random_uuid(), 10, 'UTC', null) as r`)).rows[0].r).toEqual({ outcome: "not_available" });
});

it("closes with the ministry's other public forms on the Free plan, and lets a page opened before send for two hours", async () => {
  await f.admin.query("insert into ministry_intake_grace(tenant_id,free_limit,started_at,ends_at,ended_at) values($1,0,now() - interval '31 days',now() - interval '1 day',now() - interval '1 hour')", [tenant]);
  expect(await bookingClosed(f.db, handle)).toBe(false);
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
  try {
    expect(await bookingClosed(f.db, handle)).toBe(true);
    expect(await bookingClosed(f.db, handle, signBooking(Buffer.from(key, "hex"), "proof", handle, Date.now() - 2 * 3_600_000))).toBe(false);
    expect(await bookingClosed(f.db, handle, proof())).toBe(true);
  } finally { await f.admin.query("delete from ministry_intake_grace"); vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", ""); }
});
