// The visitor's side. Off for real visitors until the collection gate says yes. Everything a visitor may not know stays in the database's answer and in
// this file: free times are all that leaves it.
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { BOOKING_HOLD_MINUTES, BOOKING_OPEN_PER_ADDRESS, confirmInput, holdInput, moveInput, slotsInput,
  type ConfirmResult, type HoldResult, type ManageView, type PublicHost, type PublicSlots, type VisitorBooking } from "../../lib/booking";
import type { Database } from "../../db/client";
import { users } from "../../db/schema";
import { handleProblem } from "../../lib/link-in-bio";
import { message } from "../../i18n/messages";
import { installSealedIdentifiers } from "../crm-identifiers";
import { AccessError } from "../permissions";
import { otpPolicy } from "../auth-otp-hash";
import { chargeRateLimit } from "../request-rate-limit";
import { withUser } from "../tenancy";
import { deliverBookingCode, type BookingCodeFacts } from "../booking-email";
import { intakeClosed, markPublicIntake } from "../plan-intake";
import { addressHash, codeHash, managePath, newCode, readBooking, signBooking } from "./link";
import { seal, unseal } from "./crypto";
import { bookingKey, bookingMailOn } from "./mode";
import { dayIn, freeSlots, type SlotKind, type SlotMember } from "./slots";
import { initials } from "../../lib/initials";

type Kind = SlotKind & { name: string; place: "in_person" | "phone" | "video"; address: string };
type Member = SlotMember & { userId: string; name: string; kinds: Kind[] };
type Page = { tenantId: string; ministry: string; members: Member[] };
type Stored = { id: string; tenantId: string; version: number; status: "booked" | "cancelled"; kindId: string | null; kind: string; minutes: number; place: Kind["place"]; address: string; directions: string;
  hostUserId: string | null; hostName: string; ministry: string; name: string; startsAt: string; endsAt: string; timeZone: string; /** Sealed. */ email: string | null; videoLink: string | null; handle: string | null;
  memberTimeZone: string | null; note: string | null; /** Sealed. */ phone: string | null; newInPeople: boolean };

/** A wrong or old link, a member who is not shown, a meeting that is off and a closing ministry are the same answer. */
const unavailable = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const invalid = () => new AccessError(400, message("Errors.somethingWentWrongPleaseTryAgain"));
function visitorKey() {
  const key = bookingKey();
  if (!key) throw unavailable();
  return key;
}
const zoneOk = (zone: string) => { try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return true; } catch { return false; } };

async function page(db: Database, handle: string) {
  if (handleProblem(handle) !== null) throw unavailable();
  const { rows: [row] } = await db.execute<{ data: Page | null }>(sql`select public.booking_public(${handle}) as data`);
  if (!row?.data || !row.data.members.length) throw unavailable();
  return row.data;
}
function meeting(data: Page, kindId: string) {
  for (const member of data.members) { const kind = member.kinds.find((k) => k.id === kindId); if (kind) return { member, kind }; }
  throw unavailable();
}

export async function bookingOffer(db: Database, handle: string): Promise<{ hosts: PublicHost[]; proof: string }> {
  const key = visitorKey(), data = await page(db, handle);
  const hosts = data.members.map((member) => {
    const today = dayIn(Date.now(), member.timeZone);
    const first = member.kinds.map((kind) => freeSlots(member, kind, today, 60, member.timeZone)[0]).filter(Boolean).toSorted()[0];
    return { name: member.name, initials: initials(member.name), photo: null, timeZone: member.timeZone, nextFree: first ?? null,
      kinds: member.kinds.map((k) => ({ id: k.id, name: k.name, minutes: k.minutes, place: k.place, address: k.address })) };
  });
  return { hosts, proof: signBooking(key, "proof", handle, Date.now()) };
}

/** Booking is a public way in (0404): on the Free plan it closes with the ministry's other forms. A page opened while open may still send for two hours. */
export async function bookingClosed(db: Database, handle: string, opened?: unknown) {
  const key = visitorKey(), proof = typeof opened === "string" ? readBooking(key, "proof", opened) : null;
  return intakeClosed(db, "bio", handle, proof && proof.id === handle ? new Date(proof.n) : null);
}

export async function bookingSlots(db: Database, handle: string, query: unknown): Promise<PublicSlots> {
  visitorKey();
  const input = slotsInput.parse(query);
  if (!zoneOk(input.timeZone)) throw invalid();
  const { member, kind } = meeting(await page(db, handle), input.kind);
  return { slots: freeSlots(member, kind, input.from, input.days, input.timeZone) };
}

/** Whether the start is one of the free times, as the server works them out now. */
const free = (member: Member, kind: Kind, startsAt: string, zone: string, moving: string | null = null) =>
  freeSlots(member, kind, dayIn(Date.parse(startsAt), zone), 1, zone, Date.now(), moving).includes(new Date(startsAt).toISOString());

async function stored(db: Database, id: string, version: number) {
  if (!z.uuid().safeParse(id).success) throw unavailable();
  const { rows: [row] } = await db.execute<{ data: Stored | null }>(sql`select public.booking_read(${id}::uuid, ${version}) as data`);
  if (!row?.data) throw unavailable();
  return row.data;
}
export function visitorView(key: Buffer, b: Stored): VisitorBooking {
  const manage = managePath(key, b.id, b.version), token = manage.slice("/booking/".length);
  return { kind: b.kind, minutes: b.minutes, place: b.place, hostName: b.hostName, ministry: b.ministry, startsAt: new Date(b.startsAt).toISOString(), endsAt: new Date(b.endsAt).toISOString(),
    timeZone: b.timeZone, address: b.address, directions: b.directions, manage, join: b.place === "video" && b.videoLink ? `${manage}/join` : null,
    calendarFile: `/api/public/booking/${token}/calendar`, email: unseal(key, b.email) ?? "", emailed: bookingMailOn() };
}
export const storedBooking = stored;

async function verifiedEmail(db: Database, user: string) {
  const [row] = await db.select({ email: users.email, verified: users.emailVerified }).from(users).where(eq(users.id, user));
  return row?.verified ? row.email.toLowerCase() : null;
}

type Confirmed = { outcome: "booked" | "wrong_code" | "expired" | "limit"; id?: string; version?: number; ministry?: string };
type Held = { email: string | null; phone: string | null; address: string; ministry: string; live: boolean };

/** Turns a held time into a booking: `code` null for the signed-in person whose confirmed address held it, else the hash of the typed code. */
async function book(db: Database, key: Buffer, id: string, user: string | null, code: string | null): Promise<ConfirmResult> {
  const { rows: [{ held }] } = await db.execute<{ held: Held | null }>(sql`select public.booking_held(${id}::uuid) as held`);
  const email = unseal(key, held?.email ?? null), phone = unseal(key, held?.phone ?? null)?.replace(/[\s().-]/g, "") ?? null;
  if (!held || !email) return { outcome: "expired" };
  const run = async (tx: Parameters<Parameters<Database["transaction"]>[0]>[0]) => {
    await installSealedIdentifiers(tx, { email, phone: phone ?? undefined });
    // The person this adds came in by a public way, and counts with the others.
    await markPublicIntake(tx);
    return (await tx.execute<{ r: Confirmed }>(sql`select public.booking_confirm(${id}::uuid, ${held.address}, ${email}, ${phone}, ${code}, ${BOOKING_OPEN_PER_ADDRESS}) as r`)).rows[0].r;
  };
  const r = user ? await withUser(db, user, run) : await db.transaction(run);
  if (r.outcome === "limit") return { outcome: "limit", ministry: r.ministry! };
  if (r.outcome !== "booked") return { outcome: r.outcome };
  return { outcome: "booked", booking: visitorView(key, await stored(db, r.id!, r.version!)) };
}

/**
 * The limits of code mail for one address, with the numbers of sign-in codes (one a minute, five an hour, twenty a day) and a count of its own, kept under
 * the address's fingerprint. No account is looked up and nothing of sign-in is touched.
 */
async function reserveCodeMail(db: Pick<Database, "execute">, counter: string) {
  const { rowCount } = await db.execute(sql`
    insert into otp_cooldowns (email, sent_at, issued_at, reservation_id) values (${counter}, now(), array[now()], gen_random_uuid())
    on conflict (email) do update set sent_at = now(),
      issued_at = array(select t from unnest(otp_cooldowns.issued_at) t where t > now() - interval '24 hours') || array[now()]
    where otp_cooldowns.sent_at <= now() - interval '60 seconds'
      and (select count(*) from unnest(otp_cooldowns.issued_at) t where t > now() - interval '1 hour') < ${otpPolicy.codesPerHour}
      and (select count(*) from unnest(otp_cooldowns.issued_at) t where t > now() - interval '24 hours') < ${otpPolicy.codesPerDay}
    returning sent_at`);
  if (!rowCount) throw new AccessError(429, message("Errors.pleaseWaitBeforeRequestingAnotherCode60Seconds"));
}

/**
 * What became of the code mail of one hold, kept beside the limits so that a second press while it is on its way answers as the first does:
 * `sending`, then `sent` or `failed`. A send silent for a minute no longer counts.
 */
async function codeMailState(db: Pick<Database, "execute">, mail: string) {
  const { rows: [row] } = await db.execute<{ state: "sending" | "sent" | "failed" | null }>(sql`
    select case when sent_at = '-infinity' then 'failed' when cardinality(issued_at) > 0 then 'sent'
      when sent_at > clock_timestamp() - interval '60 seconds' then 'sending' end as state from otp_cooldowns where email = ${mail}`);
  return row?.state ?? null;
}
/** Waits, holding no connection or lock, for the press that is mailing. Its failure is this one's too: nothing is sent a second time. */
async function awaitCodeMail(db: Database, mail: string) {
  for (const until = Date.now() + 20_000; Date.now() < until;) {
    const state = await codeMailState(db, mail);
    if (state === "sent") return;
    if (state !== "sending") throw invalid();
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new AccessError(429, message("Errors.pleaseWaitBeforeRequestingAnotherCode60Seconds"));
}

export type BookingCodeSender = (mail: BookingCodeFacts & { to: string }) => Promise<void>;

/** `visitor` is the request's keyed address for the limits; `user` the signed-in account, if any. */
export async function holdBooking(db: Database, handle: string, raw: unknown, visitor: string, user: string | null, send: BookingCodeSender = deliverBookingCode): Promise<HoldResult> {
  const key = visitorKey(), input = holdInput.parse(raw);
  const proof = readBooking(key, "proof", input.proof);
  // Sooner than a second after the page was opened is not a person; a page an hour old asks again.
  if (!proof || proof.id !== handle || Date.now() - proof.n < 1_000 || Date.now() - proof.n > 3_600_000 || !zoneOk(input.timeZone)) throw invalid();
  const limit = await chargeRateLimit(db, "booking:", `hold:${visitor}`, 10, 60_000, Date.now(), false);
  if (limit.limited) throw new AccessError(429, message("Errors.somethingWentWrongPleaseTryAgain"));
  const data = await page(db, handle), { member, kind } = meeting(data, input.kind);
  if ((kind.place === "phone") !== Boolean(input.phone?.trim())) throw invalid();
  const email = input.email.toLowerCase(), address = addressHash(key, email), phone = input.phone?.trim();
  const signedIn = user !== null && await verifiedEmail(db, user) === email;
  // The hold this page already has, by its own token: it takes no time from the person who holds it.
  const own = input.previous ? readBooking(key, "hold", input.previous) : null, previous = own && z.uuid().safeParse(own.id).success ? own.id : null;
  if (!free(member, kind, input.startsAt, input.timeZone, previous)) {
    // A second press of the same attempt finds its own time held; anything else there is somebody else's.
    const { rows: [{ again }] } = await db.execute<{ again: boolean }>(sql`select public.booking_attempted(${input.requestId}::uuid, ${address}, ${input.kind}::uuid, ${input.startsAt}::timestamptz) as again`);
    if (!again) return { outcome: "taken" };
  }
  type Held_ = { outcome: "held" | "booked" | "taken" | "not_available"; id?: string; expiresAt?: string; version?: number; created?: boolean; kept?: boolean };
  // The same attempt arriving twice at once is worked one after the other, and the hold is kept only together with its mail reservation and code:
  // over the address's limit everything is rolled back, so a hold just made is let go and never one that another request is sending a code for.
  const press = crypto.randomUUID();
  const { r, code, mailing } = await db.transaction(async (tx) => {
    const attempt = sql`hashtextextended(${`booking_attempt:${address}:${input.requestId}`}, 0)`;
    const { rows: [{ alone }] } = await tx.execute<{ alone: boolean }>(sql`select pg_try_advisory_xact_lock(${attempt}) as alone`);
    if (!alone) await tx.execute(sql`select pg_advisory_xact_lock(${attempt})`);
    const { rows: [{ r }] } = await tx.execute<{ r: Held_ }>(
      sql`select public.booking_hold(${input.kind}::uuid, ${input.startsAt}::timestamptz, ${input.timeZone}, ${input.name}, ${address}, ${seal(key, email)}, ${phone ? seal(key, phone) : null},
        ${input.note?.trim() || null}, ${input.requestId}::uuid, ${BOOKING_HOLD_MINUTES}, ${member.timeZone}, ${previous}::uuid) as r`);
    // No new code for a signed-in person or for a hold moved to another time.
    if (r.outcome !== "held" || signedIn || r.kept) return { r, code: null, mailing: null };
    const mail = `booking-send:${address}:${r.id}`, state = await codeMailState(tx, mail);
    // A second press while the first one's mail is on its way, or one that waited for the first: it answers as that mail went.
    if (state === "sending" || (!alone && state)) return { r, code: null, mailing: mail };
    // Mailed only for a time actually held, so losing a race costs no wait.
    await reserveCodeMail(tx, `booking:${address}`);
    const code = newCode();
    const { rows: [{ stored: kept }] } = await tx.execute<{ stored: boolean }>(sql`select public.booking_code_set(${r.id!}::uuid, ${address}, ${codeHash(key, r.id!, address, code)}) as stored`);
    // The hold ran out meanwhile: a code that cannot confirm it is not sent, and the reservation is undone.
    if (!kept) throw invalid();
    await tx.execute(sql`insert into otp_cooldowns (email, sent_at, issued_at, reservation_id) values (${mail}, clock_timestamp(), '{}', ${press}::uuid)
      on conflict (email) do update set sent_at = excluded.sent_at, issued_at = excluded.issued_at, reservation_id = excluded.reservation_id`);
    return { r, code, mailing: mail };
  });
  if (r.outcome === "taken") return { outcome: "taken" };
  if (r.outcome === "not_available") throw unavailable();
  if (r.outcome === "booked") {
    // A second tap after it was booked. Only its own person is shown it.
    return signedIn ? { outcome: "booked", booking: visitorView(key, await stored(db, r.id!, r.version!)) } : { outcome: "taken" };
  }
  if (signedIn) {
    const done = await book(db, key, r.id!, user, null);
    if (done.outcome === "booked" || done.outcome === "limit") return done;
    return { outcome: "taken" };
  }
  const held = { outcome: "held" as const, hold: signBooking(key, "hold", r.id!, Date.parse(r.expiresAt!)), expiresAt: new Date(r.expiresAt!).toISOString() };
  if (!mailing) return held;
  if (!code) { await awaitCodeMail(db, mailing); return held; }
  // Only this press's own record is settled: a later send of the same hold keeps its own.
  const record = sql`email = ${mailing} and reservation_id = ${press}::uuid`;
  try {
    await send({ to: email, code, ministry: data.ministry, meeting: { kind: kind.name, startsAt: new Date(input.startsAt), endsAt: new Date(Date.parse(input.startsAt) + kind.minutes * 60_000), timeZone: input.timeZone } });
  } catch (error) {
    await db.execute(sql`update otp_cooldowns set sent_at = '-infinity' where ${record}`);
    throw error;
  }
  await db.execute(sql`update otp_cooldowns set issued_at = array[clock_timestamp()] where ${record}`);
  return held;
}

/** The typed code: no account and no session. */
export async function confirmBooking(db: Database, _handle: string, raw: unknown): Promise<ConfirmResult> {
  const key = visitorKey(), input = confirmInput.parse(raw), hold = readBooking(key, "hold", input.hold);
  if (!hold || !z.uuid().safeParse(hold.id).success) throw unavailable();
  const { rows: [{ held }] } = await db.execute<{ held: Held | null }>(sql`select public.booking_held(${hold.id}::uuid) as held`);
  if (!held) return { outcome: "expired" };
  return book(db, key, hold.id, null, codeHash(key, hold.id, held.address, input.code));
}

async function linked(db: Database, token: string) {
  const key = visitorKey(), link = readBooking(key, "manage", token);
  if (!link) throw unavailable();
  return { key, booking: await stored(db, link.id, link.n) };
}
const over = (b: Stored) => Date.parse(b.endsAt) <= Date.now();

export async function manageBooking(db: Database, token: string): Promise<ManageView> {
  const { key, booking } = await linked(db, token);
  // The link stops after the meeting.
  if (over(booking) || !booking.handle) throw unavailable();
  return { ...visitorView(key, booking), state: booking.status, kindId: booking.kindId ?? "", handle: booking.handle };
}
async function movable(db: Database, token: string) {
  const { key, booking } = await linked(db, token);
  if (over(booking) || booking.status !== "booked" || !booking.handle || !booking.kindId) throw unavailable();
  const { member, kind } = meeting(await page(db, booking.handle), booking.kindId);
  if (member.userId !== booking.hostUserId) throw unavailable();
  return { key, booking, member, kind };
}
export async function manageSlots(db: Database, token: string, query: unknown): Promise<PublicSlots> {
  const input = slotsInput.omit({ kind: true }).parse(query);
  if (!zoneOk(input.timeZone)) throw invalid();
  const { booking, member, kind } = await movable(db, token);
  return { slots: freeSlots(member, kind, input.from, input.days, input.timeZone, Date.now(), booking.id) };
}
async function change(db: Database, key: Buffer, booking: Stored, startsAt: string | null) {
  const { rows: [{ r }] } = await db.execute<{ r: { outcome: "moved" | "cancelled" | "taken" | "not_available"; version?: number } }>(
    sql`select public.booking_change(${booking.id}::uuid, ${booking.version}, ${startsAt}::timestamptz) as r`);
  if (r.outcome === "not_available") throw unavailable();
  return r;
}
export async function moveByLink(db: Database, token: string, raw: unknown): Promise<{ booking: VisitorBooking } | { outcome: "taken" }> {
  const { startsAt } = moveInput.parse(raw), { key, booking, member, kind } = await movable(db, token);
  if (!free(member, kind, startsAt, booking.timeZone, booking.id)) return { outcome: "taken" };
  const moved = await change(db, key, booking, startsAt);
  if (moved.outcome === "taken") return { outcome: "taken" };
  return { booking: visitorView(key, await stored(db, booking.id, moved.version!)) };
}
export async function cancelByLink(db: Database, token: string): Promise<{ outcome: "cancelled" }> {
  const { key, booking } = await linked(db, token);
  if (over(booking)) throw unavailable();
  if (booking.status === "booked") await change(db, key, booking, null);
  return { outcome: "cancelled" };
}

const icsText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, (mark) => `\\${mark}`);
const icsTime = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** The calendar file. It carries the meeting, never the video link or the note. */
export async function bookingCalendar(db: Database, token: string): Promise<string> {
  const { booking } = await linked(db, token);
  if (over(booking) || booking.status !== "booked") throw unavailable();
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Harvest//Booking//EN", "BEGIN:VEVENT", `UID:${booking.id}@booking`, `DTSTAMP:${icsTime(new Date().toISOString())}`,
    `DTSTART:${icsTime(booking.startsAt)}`, `DTEND:${icsTime(booking.endsAt)}`, `SUMMARY:${icsText(`${booking.kind}, ${booking.hostName}`)}`,
    ...(booking.place === "in_person" && booking.address ? [`LOCATION:${icsText(booking.address)}`] : []), `DESCRIPTION:${icsText(booking.ministry)}`,
    "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

/** The video site's name, and the link for when the person chooses to open it. */
export async function bookingJoin(db: Database, token: string): Promise<{ site: string; url: string }> {
  const { booking } = await linked(db, token);
  if (over(booking) || booking.status !== "booked" || booking.place !== "video" || !booking.videoLink) throw unavailable();
  return { site: new URL(booking.videoLink).hostname, url: booking.videoLink };
}
