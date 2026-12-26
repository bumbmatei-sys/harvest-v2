/**
 * Book a meeting (docs/design/reference/booking/README.md): the shapes the screens, the server and the emails share. Free meetings with one person of
 * the team. Every moment is an ISO string in UTC; hours a member keeps are local "HH:MM" with a named zone.
 */
import { z } from "zod";

/** How long things are kept (decided by the founder, 26 December 2026). Run by public.booking_cleanup(days, months) on the one clean-up schedule. */
export const BOOKING_NOTE_DAYS = 30;
export const BOOKING_KEEP_MONTHS = 12;
/** A time is held this long while the visitor confirms the address. */
export const BOOKING_HOLD_MINUTES = 10;
/** Open (held or coming) bookings one address may have with one ministry. */
export const BOOKING_OPEN_PER_ADDRESS = 3;

export const bookingDurations = [15, 30, 45, 60] as const;
export const bookingPlaces = ["in_person", "phone", "video"] as const;
export type BookingPlace = typeof bookingPlaces[number];
export const videoProviders = ["zoom", "google_meet", "other"] as const;
export type VideoProvider = typeof videoProviders[number];
export const bookingBreaks = [0, 5, 10, 15, 30, 45, 60] as const;
/** Hours before the start that a time must be booked at the latest. */
export const bookingNotice = [0, 1, 2, 4, 12, 24, 48, 168] as const;

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const day = z.iso.date();
const id = z.uuid();
const moment = z.iso.datetime();
const zone = z.string().min(1).max(64);
const words = (max: number) => z.string().trim().max(max);

export const hoursRange = z.strictObject({ from: clock, to: clock }).refine((r) => r.from < r.to);
/** Monday first; an empty list is "not free". */
export const weeklyHours = z.array(z.array(hoursRange).max(4)).length(7);
export type WeeklyHours = z.infer<typeof weeklyHours>;

/** A member's own settings. `offered` is the member's own yes: nothing shows "Meet with …" without it. */
export const memberInput = z.strictObject({ offered: z.boolean(), /** Empty while not known; visitors cannot be offered times then. */ timeZone: z.string().max(64), hours: weeklyHours, hideBusy: z.boolean(),
  videoProvider: z.enum(videoProviders).nullable(), videoLink: z.url({ protocol: /^https$/ }).max(500).nullable(), waitingRoomSeen: z.boolean() });
export type MemberSettings = z.infer<typeof memberInput>;

export const daysOffInput = z.strictObject({ from: day, to: day, label: words(80) }).refine((r) => r.from <= r.to);
export type DaysOff = { id: string; from: string; to: string; label: string };

export const kindInput = z.strictObject({ name: words(80).min(1), minutes: z.union(bookingDurations.map((n) => z.literal(n))), place: z.enum(bookingPlaces),
  /** In person only. */ address: words(200), directions: words(500),
  breakMinutes: z.union(bookingBreaks.map((n) => z.literal(n))), noticeHours: z.union(bookingNotice.map((n) => z.literal(n))), maxPerDay: z.int().min(1).max(20),
  emailBooked: z.boolean(), emailDayBefore: z.boolean(), emailHourBefore: z.boolean(), active: z.boolean() });
export type KindInput = z.infer<typeof kindInput>;
export type BookingKind = KindInput & { id: string; hostUserId: string; hostName: string };

/** The page's block ("Meet with …"). */
export const bookingBlockLooks = ["list", "button"] as const;

// ---- What visitors see. Never why a time is missing, never the video link. ----
/** No directions here: the person gets those only after booking (`VisitorBooking.directions`). */
export type PublicKind = { id: string; name: string; minutes: number; place: BookingPlace; address: string };
export type PublicHost = { name: string; initials: string; photo: string | null; timeZone: string; kinds: PublicKind[]; nextFree: string | null };
export type PublicSlots = { slots: string[] };

export const slotsInput = z.strictObject({ kind: id, from: day, days: z.coerce.number().int().min(1).max(62), timeZone: zone });
export const holdInput = z.strictObject({ kind: id, startsAt: moment, timeZone: zone, name: words(80).min(1), email: z.email().max(254),
  /** Required for phone meetings, refused otherwise. */ phone: words(40).nullable(), note: words(1000).nullable(),
  /** The `hold` of the time this page already holds, if it does: it is let go (same address: kept, moved to the new choice, the same code still works). */
  previous: z.string().max(200).optional(),
  /** One per attempt: a double tap makes one booking. */ requestId: id, proof: z.string().max(300), website: z.literal("").optional() });
export type HoldInput = z.infer<typeof holdInput>;
/**
 * `held` waits for the six-digit code sent to the address (no account, nobody is signed in); `booked` is done, for someone already signed in with that
 * confirmed address. `taken`: somebody else got the time, show the times again. `limit`: "You can't book more meetings with {ministry} right now."
 * A second hold with the same requestId sends a new code.
 */
export type HoldResult = { outcome: "held"; hold: string; expiresAt: string } | { outcome: "booked"; booking: VisitorBooking } | { outcome: "taken" } | { outcome: "limit"; ministry: string };
export const confirmInput = z.strictObject({ hold: z.string().min(20).max(200), code: z.string().regex(/^\d{6}$/) });
/** `expired`: the ten minutes are over or the code was tried five times; choose the time again. */
export type ConfirmResult = { outcome: "booked"; booking: VisitorBooking } | { outcome: "wrong_code" } | { outcome: "expired" } | { outcome: "limit"; ministry: string };

/** The booking as the person who made it sees it. `manage` is the signed address path; `join` leads to the page that names the video site first. */
export type VisitorBooking = { kind: string; minutes: number; place: BookingPlace; hostName: string; ministry: string; startsAt: string; endsAt: string; timeZone: string;
  address: string; directions: string; manage: string; join: string | null; calendarFile: string; email: string; /** False while real sending is off: say nothing was emailed. */ emailed: boolean };
export type ManageView = VisitorBooking & { state: "booked" | "cancelled" | "past"; kindId: string; handle: string };
export const moveInput = z.strictObject({ startsAt: moment });

// ---- What the team sees. ----
export type BookingTab = "coming" | "past" | "cancelled";
export type TeamBooking = { id: string; kind: string; place: BookingPlace; hostUserId: string; hostName: string; name: string; startsAt: string; endsAt: string; status: "booked" | "cancelled" };
/** The note and the address only for the member who is met, owners and admins (null otherwise). */
export type TeamBookingDetail = TeamBooking & { email: string | null; phone: string | null; note: string | null; contactId: string | null; canChange: boolean; /** The member left: an owner keeps, moves or cancels it. */ needsHost: boolean };
export type BookingOverview = { me: MemberSettings & { userId: string; name: string }; daysOff: DaysOff[]; kinds: BookingKind[]; coming: number;
  /** May see and change everybody's (owner, admin). */ manageAll: boolean; publicPath: string | null; /** False: visitors cannot book here yet. */ visitorsOpen: boolean };

// ---- What the emails get (Builder 7). ----
export const bookingMailKinds = ["booked", "day_before", "hour_before", "moved", "new_member", "cancelled", "team"] as const;
export type BookingMailKind = typeof bookingMailKinds[number];
export type BookingMail = { id: string; kind: BookingMailKind; to: "visitor" | "member"; address: string; booking: VisitorBooking; visitorName: string;
  memberTimeZone: string; ministryAddress: string | null; /** The video site's name, never the link. */ site: string | null;
  /** Which reminders this meeting sends. */ reminders: { dayBefore: boolean; hourBefore: boolean };
  /** For the member's mails only; null for the visitor's. */ member: { visitorEmail: string; phone: string | null; note: string | null; newInPeople: boolean; /** The booking in Harvest, as a path. */ openPath: string } | null };
