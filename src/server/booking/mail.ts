// What the emails send (Builder 7): claim what is due, send it, say how it went. Nothing is claimed twice, and nothing for a cancelled meeting.
import { sql } from "drizzle-orm";
import type { BookingMail, BookingMailKind } from "../../lib/booking";
import type { Database } from "../../db/client";
import { factBlock } from "../../lib/link-in-bio";
import { unseal } from "./crypto";
import { bookingKey, bookingMailOn } from "./mode";
import { storedBooking, visitorView } from "./public";

/** The ministry's published address, for the foot of a mail. */
async function ministryAddress(db: Database, handle: string | null) {
  if (!handle) return null;
  const { rows: [row] } = await db.execute<{ data: { locations?: unknown[] } | null }>(sql`select public.ministry_bio_facts(${handle}, null) as data`);
  const [block] = factBlock({ type: "locations", id: "mail", title: "", hidden: false, tab: "home" } as Parameters<typeof factBlock>[0], { fields: {}, locations: row?.data?.locations ?? [] } as Parameters<typeof factBlock>[1]);
  return block && "places" in block ? (block.places as { address: string }[])[0]?.address ?? null : null;
}

/** Mails due now, only while real sending is on (the synthetic test mailbox counts). */
export async function claimBookingMails(db: Database, limit: number): Promise<BookingMail[]> {
  const key = bookingKey();
  if (!key || !bookingMailOn()) return [];
  const { rows: [{ data }] } = await db.execute<{ data: { id: string; kind: BookingMailKind; to: "visitor" | "member"; bookingId: string; version: number; address: string | null }[] }>(
    sql`select public.booking_mail_claim(${Math.trunc(limit)}) as data`);
  const mails: BookingMail[] = [];
  for (const row of data) {
    // One booking that cannot be read must not hold back the others: it goes back and is tried again.
    try {
      const address = row.to === "visitor" ? unseal(key, row.address) : row.address;
      if (!address) throw new Error("BOOKING_MAIL_NO_ADDRESS");
      const booking = await storedBooking(db, row.bookingId, row.version);
      const view = visitorView(key, booking);
      mails.push({ id: row.id, kind: row.kind, to: row.to, address, visitorName: booking.name, booking: view,
        memberTimeZone: booking.memberTimeZone || booking.timeZone, ministryAddress: await ministryAddress(db, booking.handle), site: view.join && booking.videoLink ? new URL(booking.videoLink).hostname : null,
        member: row.to === "member" ? { visitorEmail: view.email, phone: unseal(key, booking.phone), note: booking.note, newInPeople: booking.newInPeople,
          openPath: `/workspaces/${booking.tenantId}/bookings?booking=${booking.id}` } : null });
    } catch {
      console.error("booking_mail_failed", { id: row.id, kind: row.kind });
      await settleBookingMail(db, row.id, false);
    }
  }
  return mails;
}

/** Sent, or to be tried again. */
export async function settleBookingMail(db: Database, id: string, sent: boolean): Promise<void> {
  await db.execute(sql`select public.booking_mail_settle(${id}::uuid, ${sent})`);
}
