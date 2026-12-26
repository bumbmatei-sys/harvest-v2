// What the emails send (Builder 7): claim what is due, send it, say how it went. Nothing is claimed twice, and nothing for a cancelled meeting.
import type { BookingMail } from "../../lib/booking";
import type { Database } from "../../db/client";
const todo = (...args: unknown[]): never => { throw new Error(`BOOKING_NOT_BUILT:${args.length}`); };

/** Mails due now, only while real sending is on. */
export async function claimBookingMails(db: Database, limit: number): Promise<BookingMail[]> { return todo(db, limit); }

/** Sent, or to be tried again. */
export async function settleBookingMail(db: Database, id: string, sent: boolean): Promise<void> { return todo(db, id, sent); }
