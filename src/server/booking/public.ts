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
import { chargeRateLimit } from "../request-rate-limit";
import { withUser } from "../tenancy";
import { addressHash, managePath, readBooking, signBooking } from "./link";
import { bookingKey, bookingMailOn } from "./mode";
import { dayIn, freeSlots, type SlotKind, type SlotMember } from "./slots";

type Kind = SlotKind & { name: string; place: "in_person" | "phone" | "video"; address: string; directions: string };
type Member = SlotMember & { userId: string; name: string; kinds: Kind[] };
type Page = { tenantId: string; ministry: string; members: Member[] };
type Stored = { id: string; tenantId: string; version: number; status: "booked" | "cancelled"; kindId: string | null; kind: string; minutes: number; place: Kind["place"]; address: string; directions: string;
  hostUserId: string | null; hostName: string; ministry: string; name: string; startsAt: string; endsAt: string; timeZone: string; email: string; videoLink: string | null; handle: string | null };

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
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]?.toUpperCase() ?? "").join("");

export async function bookingOffer(db: Database, handle: string): Promise<{ hosts: PublicHost[]; proof: string }> {
  const key = visitorKey(), data = await page(db, handle);
  const hosts = data.members.map((member) => {
    const today = dayIn(Date.now(), member.timeZone);
    const first = member.kinds.map((kind) => freeSlots(member, kind, today, 60, member.timeZone)[0]).filter(Boolean).toSorted()[0];
    return { name: member.name, initials: initials(member.name), photo: null, timeZone: member.timeZone, nextFree: first ?? null,
      kinds: member.kinds.map((k) => ({ id: k.id, name: k.name, minutes: k.minutes, place: k.place, address: k.address, directions: k.directions })) };
  });
  return { hosts, proof: signBooking(key, "proof", handle, Date.now()) };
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
    calendarFile: `/api/public/booking/${token}/calendar`, email: b.email, emailed: bookingMailOn() };
}
export const storedBooking = stored;

async function verifiedEmail(db: Database, user: string) {
  const [row] = await db.select({ email: users.email, verified: users.emailVerified }).from(users).where(eq(users.id, user));
  return row?.verified ? row.email.toLowerCase() : null;
}

/** Books a held time for the signed-in person whose confirmed address held it. */
async function book(db: Database, key: Buffer, id: string, user: string, email: string): Promise<ConfirmResult> {
  const address = addressHash(key, email);
  const outcome = await withUser(db, user, async (tx) => {
    const { rows: [held] } = await tx.execute<{ phone: string | null }>(sql`select public.booking_held_phone(${id}::uuid, ${address}) as phone`);
    await installSealedIdentifiers(tx, { email, phone: held?.phone?.replace(/[\s().-]/g, "") });
    return (await tx.execute<{ r: { outcome: "booked" | "taken" | "not_available"; id?: string; version?: number } }>(sql`select public.booking_confirm(${id}::uuid, ${address}, ${email}) as r`)).rows[0].r;
  });
  if (outcome.outcome === "taken") return { outcome: "taken" };
  if (outcome.outcome !== "booked") throw unavailable();
  return { outcome: "booked", booking: visitorView(key, await stored(db, outcome.id!, outcome.version!)) };
}

/** `visitor` is the request's keyed address for the limits; `user` the signed-in account, if any. */
export async function holdBooking(db: Database, handle: string, raw: unknown, visitor: string, user: string | null): Promise<HoldResult> {
  const key = visitorKey(), input = holdInput.parse(raw);
  const proof = readBooking(key, "proof", input.proof);
  // Sooner than a second after the page was opened is not a person; a page an hour old asks again.
  if (!proof || proof.id !== handle || Date.now() - proof.n < 1_000 || Date.now() - proof.n > 3_600_000 || !zoneOk(input.timeZone)) throw invalid();
  const limit = await chargeRateLimit(db, "booking:", `hold:${visitor}`, 10, 60_000, Date.now(), false);
  if (limit.limited) throw new AccessError(429, message("Errors.somethingWentWrongPleaseTryAgain"));
  const data = await page(db, handle), { member, kind } = meeting(data, input.kind);
  if ((kind.place === "phone") !== Boolean(input.phone?.trim())) throw invalid();
  if (!free(member, kind, input.startsAt, input.timeZone)) return { outcome: "taken" };
  const email = input.email.toLowerCase();
  const { rows: [{ r }] } = await db.execute<{ r: { outcome: "held" | "booked" | "taken" | "limit" | "not_available"; id?: string; expiresAt?: string; version?: number } }>(
    sql`select public.booking_hold(${input.kind}::uuid, ${input.startsAt}::timestamptz, ${input.timeZone}, ${input.name}, ${addressHash(key, email)}, ${input.phone?.trim() || null}, ${input.note?.trim() || null},
      ${input.requestId}::uuid, ${BOOKING_HOLD_MINUTES}, ${BOOKING_OPEN_PER_ADDRESS}, ${member.timeZone}) as r`);
  if (r.outcome === "taken") return { outcome: "taken" };
  // Too many open bookings for this address: the same answer as a time somebody else got, so nothing is said about the address.
  if (r.outcome === "limit") return { outcome: "taken" };
  if (r.outcome === "not_available") throw unavailable();
  if (r.outcome === "booked") {
    // A second tap after it was booked. Only its own person is shown it.
    if (user && await verifiedEmail(db, user) === email) return { outcome: "booked", booking: visitorView(key, await stored(db, r.id!, r.version!)) };
    return { outcome: "taken" };
  }
  if (user && await verifiedEmail(db, user) === email) {
    const done = await book(db, key, r.id!, user, email);
    return done.outcome === "booked" ? done : { outcome: "taken" };
  }
  return { outcome: "held", hold: signBooking(key, "hold", r.id!, Date.parse(r.expiresAt!)), expiresAt: new Date(r.expiresAt!).toISOString() };
}

export async function confirmBooking(db: Database, _handle: string, raw: unknown, user: string): Promise<ConfirmResult> {
  const key = visitorKey(), hold = readBooking(key, "hold", confirmInput.parse(raw).hold);
  if (!hold || !z.uuid().safeParse(hold.id).success) throw unavailable();
  const email = await verifiedEmail(db, user);
  if (!email) throw unavailable();
  return book(db, key, hold.id, user, email);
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
  if (booking.status !== "booked") throw unavailable();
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
