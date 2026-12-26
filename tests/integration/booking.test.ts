import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { bookingOffer, bookingSlots, cancelByLink, confirmBooking, holdBooking, manageBooking, manageSlots, moveByLink } from "../../src/server/booking/public";
import { claimBookingMails, settleBookingMail } from "../../src/server/booking/mail";
import { signBooking } from "../../src/server/booking/link";
import { bookingOverview, createKind, getBooking, listBookings, saveMySettings } from "../../src/server/booking/team";
import { createWorkspace, putMember } from "../../src/server/workspaces";

// Book a meeting, against the database: restricted migration owner, synthetic people only.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, kind: string, day: string;
const owner = "book-owner", member = "book-member", visitor = "book-visitor", other = "book-other", key = "ab".repeat(32), handle = "grace-book";
const everyDay = [0, 1, 2, 3, 4, 5, 6].map(() => [{ from: "09:00", to: "12:00" }]);
const mail = (id: string) => `${id}@example.invalid`;
const proof = () => signBooking(Buffer.from(key, "hex"), "proof", handle, Date.now() - 5_000);
const slots = async () => (await bookingSlots(f.db, handle, { kind, from: day, days: 1, timeZone: "UTC" })).slots;
const hold = (startsAt: string, email: string, user: string | null = null, requestId = crypto.randomUUID()) =>
  holdBooking(f.db, handle, { kind, startsAt, timeZone: "UTC", name: "Maya Reed", email, phone: null, note: "Synthetic note", requestId, proof: proof() }, "test-visitor", user);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  vi.stubEnv("HARVEST_BOOKING", "synthetic"); vi.stubEnv("HARVEST_BOOKING_TEST_KEY", key); vi.stubEnv("HARVEST_BOOKING_MAIL", "synthetic");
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

it("gives one time to one person, holds it until the address is confirmed, and saves the person only then", async () => {
  const [first] = await slots();
  const requestId = crypto.randomUUID();
  const [a, b] = await Promise.all([hold(first, mail(visitor), null, requestId), hold(first, mail(other))]);
  expect([a.outcome, b.outcome].toSorted()).toEqual(["held", "taken"]);
  expect((await f.admin.query("select count(*)::int n from contacts")).rows[0].n).toBe(0);
  expect(await slots()).not.toContain(first);
  const winner = a.outcome === "held" ? { held: a, user: visitor, stranger: other } : { held: b as typeof a, user: other, stranger: visitor };
  if (winner.held.outcome !== "held") throw new Error("no hold");
  await expect(confirmBooking(f.db, handle, { hold: winner.held.hold }, winner.stranger)).resolves.toEqual({ outcome: "taken" });
  const done = await confirmBooking(f.db, handle, { hold: winner.held.hold }, winner.user);
  expect(done).toMatchObject({ outcome: "booked", booking: { hostName: "Daniel Park", place: "in_person", join: null } });
  expect((await f.admin.query("select count(*)::int n from contacts")).rows[0].n).toBe(1);
  // A second press of the same button is the same booking.
  expect(await confirmBooking(f.db, handle, { hold: winner.held.hold }, winner.user)).toMatchObject({ outcome: "booked" });
  expect((await f.admin.query("select count(*)::int n from bookings")).rows[0].n).toBe(1);
});

it("books at once for someone signed in, moves by the signed link and stops the old one, then cancels", async () => {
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

it("downloads what a person booked, and the clean-up erases notes and then bookings", async () => {
  const data = await f.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${visitor}, true)`);
    return (await tx.execute<{ d: unknown }>(sql`select public.account_export() as d`)).rows[0].d;
  });
  expect(JSON.stringify(data)).toContain("meetingsBooked");
  await f.admin.query("update bookings set starts_at = now() - interval '40 days', ends_at = now() - interval '40 days' + interval '30 minutes', note = 'x' where id = (select id from bookings limit 1)");
  await f.admin.query("select public.booking_cleanup(30, 12)");
  expect((await f.admin.query("select count(*)::int n from bookings where note is not null and ends_at < now() - interval '30 days'")).rows[0].n).toBe(0);
});
