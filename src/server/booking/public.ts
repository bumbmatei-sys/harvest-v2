// The visitor's side. Off for real visitors until the collection gate says yes.
import type { ConfirmResult, HoldResult, ManageView, PublicHost, PublicSlots, VisitorBooking } from "../../lib/booking";
import type { Database } from "../../db/client";
const todo = (...args: unknown[]): never => { throw new Error(`BOOKING_NOT_BUILT:${args.length}`); };

/** The members who said yes and their open meetings, for the ministry's page. */
export async function bookingOffer(db: Database, handle: string): Promise<{ hosts: PublicHost[]; proof: string }> { return todo(db, handle); }

/** Free times only, never why another is missing. */
export async function bookingSlots(db: Database, handle: string, query: unknown): Promise<PublicSlots> { return todo(db, handle, query); }

/** Holds a time (or books it, for someone signed in with that confirmed address). */
export async function holdBooking(db: Database, handle: string, input: unknown, visitor: string, user: string | null): Promise<HoldResult> { return todo(db, handle, input, visitor, user); }

/** After the sign-in code: the held time becomes a booking. */
export async function confirmBooking(db: Database, handle: string, input: unknown, user: string): Promise<ConfirmResult> { return todo(db, handle, input, user); }

/** The booking behind a signed link. */
export async function manageBooking(db: Database, token: string): Promise<ManageView> { return todo(db, token); }

/** Free times for moving this booking. */
export async function manageSlots(db: Database, token: string, query: unknown): Promise<PublicSlots> { return todo(db, token, query); }

/** Moving gives a new link; the old one stops. */
export async function moveByLink(db: Database, token: string, input: unknown): Promise<{ booking: VisitorBooking } | { outcome: "taken" }> { return todo(db, token, input); }

/** Cancels from the link. */
export async function cancelByLink(db: Database, token: string): Promise<{ outcome: "cancelled" }> { return todo(db, token); }

/** The calendar file of a booking. */
export async function bookingCalendar(db: Database, token: string): Promise<string> { return todo(db, token); }

/** The video site's name, and on opening it the link. */
export async function bookingJoin(db: Database, token: string): Promise<{ site: string; url: string }> { return todo(db, token); }
