// The team's side: a member their own, owners and admins everybody's.
import type { BookingKind, BookingOverview, BookingTab, DaysOff, PublicSlots, TeamBooking, TeamBookingDetail } from "../../lib/booking";
import type { Database } from "../../db/client";
const todo = (...args: unknown[]): never => { throw new Error(`BOOKING_NOT_BUILT:${args.length}`); };

/** Everything the Meetings and Your times screens read. */
export async function bookingOverview(db: Database, userId: string, tenantId: string): Promise<BookingOverview> { return todo(db, userId, tenantId); }

/** Your own settings, the yes included. */
export async function saveMySettings(db: Database, userId: string, tenantId: string, input: unknown): Promise<BookingOverview> { return todo(db, userId, tenantId, input); }

/** Days off. */
export async function addDaysOff(db: Database, userId: string, tenantId: string, input: unknown): Promise<DaysOff> { return todo(db, userId, tenantId, input); }

/** Removes days off. */
export async function removeDaysOff(db: Database, userId: string, tenantId: string, id: string): Promise<void> { return todo(db, userId, tenantId, id); }

/** A new meeting of yours. */
export async function createKind(db: Database, userId: string, tenantId: string, input: unknown): Promise<BookingKind> { return todo(db, userId, tenantId, input); }

/** Changes a meeting. */
export async function updateKind(db: Database, userId: string, tenantId: string, id: string, input: unknown): Promise<BookingKind> { return todo(db, userId, tenantId, id, input); }

/** Removes a meeting; booked ones stay. */
export async function deleteKind(db: Database, userId: string, tenantId: string, id: string): Promise<void> { return todo(db, userId, tenantId, id); }

/** Coming, past or cancelled. */
export async function listBookings(db: Database, userId: string, tenantId: string, tab: BookingTab): Promise<{ items: TeamBooking[] }> { return todo(db, userId, tenantId, tab); }

/** One booking. */
export async function getBooking(db: Database, userId: string, tenantId: string, id: string): Promise<TeamBookingDetail> { return todo(db, userId, tenantId, id); }

/** Free times for moving it. */
export async function teamSlots(db: Database, userId: string, tenantId: string, id: string, query: unknown): Promise<PublicSlots> { return todo(db, userId, tenantId, id, query); }

/** The team moves it; the person is told. */
export async function moveBooking(db: Database, userId: string, tenantId: string, id: string, input: unknown): Promise<TeamBookingDetail | { outcome: "taken" }> { return todo(db, userId, tenantId, id, input); }

/** The team cancels it; the person is told. */
export async function cancelBooking(db: Database, userId: string, tenantId: string, id: string): Promise<TeamBookingDetail> { return todo(db, userId, tenantId, id); }

/** An owner gives a booking of someone who left to another member. */
export async function changeHost(db: Database, userId: string, tenantId: string, id: string, newHost: string): Promise<TeamBookingDetail | { outcome: "taken" }> { return todo(db, userId, tenantId, id, newHost); }
