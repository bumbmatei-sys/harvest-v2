// What the emails send (Builder 7): claim what is due, send it, say how it went. Nothing is claimed twice, and nothing for a cancelled meeting.
import { sql } from "drizzle-orm";
import type { BookingMail, BookingMailKind } from "../../lib/booking";
import type { Database } from "../../db/client";
import { unseal } from "./crypto";
import { bookingKey, bookingMailOn } from "./mode";
import { storedBooking, visitorView } from "./public";

/** Mails due now, only while real sending is on. */
export async function claimBookingMails(db: Database, limit: number): Promise<BookingMail[]> {
  const key = bookingKey();
  if (!key || !bookingMailOn()) return [];
  const { rows: [{ data }] } = await db.execute<{ data: { id: string; kind: BookingMailKind; to: "visitor" | "member"; bookingId: string; version: number; address: string | null }[] }>(
    sql`select public.booking_mail_claim(${Math.trunc(limit)}) as data`);
  const mails: BookingMail[] = [];
  for (const row of data) {
    const address = row.to === "visitor" ? unseal(key, row.address) : row.address;
    if (!address) continue;
    const booking = await storedBooking(db, row.bookingId, row.version);
    mails.push({ id: row.id, kind: row.kind, to: row.to, address, visitorName: booking.name, booking: visitorView(key, booking) });
  }
  return mails;
}

/** Sent, or to be tried again. */
export async function settleBookingMail(db: Database, id: string, sent: boolean): Promise<void> {
  await db.execute(sql`select public.booking_mail_settle(${id}::uuid, ${sent})`);
}
