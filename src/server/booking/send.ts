// Sends the booking mails that are due, through the four drawn mails (../booking-email). The database hands each mail out once and none for a
// cancelled meeting; a failed one goes back and is tried on a later run. Nothing about a mail's content or address is logged.
import type { Database } from "../../db/client";
import type { BookingMail } from "../../lib/booking";
import { bookedMail, cancelledMail, deliverBookingMail, movedMail, soonMail, teamMail, videoMail, type BookingFacts } from "../booking-email";
import type { SystemMail } from "../system-email";
import { claimBookingMails, settleBookingMail } from "./mail";
import { bookingMailOn } from "./mode";

/** The mails are written in English until a person's language is kept with a booking. */
export function writeBookingMail(mail: BookingMail): SystemMail {
  const { booking, member } = mail, team = mail.to === "member";
  const place: BookingFacts["place"] = booking.place === "in_person" ? { kind: "in_person", address: booking.address, directions: booking.directions }
    : booking.place === "phone" ? { kind: "phone", phone: member?.phone }
      : { kind: "video", joinPageUrl: booking.join ?? booking.manage, site: team ? null : mail.site };
  const facts: BookingFacts = { ministry: booking.ministry, ministryAddress: mail.ministryAddress, member: booking.hostName, visitor: mail.visitorName,
    meeting: booking.kind, startsAt: new Date(booking.startsAt), endsAt: new Date(booking.endsAt), visitorTimeZone: booking.timeZone,
    memberTimeZone: mail.memberTimeZone, place, manageUrl: booking.manage, calendarUrl: booking.calendarFile, reader: mail.to };
  if (mail.kind === "team") {
    if (!member) throw new Error("BOOKING_MAIL_WITHOUT_MEMBER");
    return teamMail({ ...facts, visitorEmail: member.visitorEmail, note: member.note, newInPeople: member.newInPeople, openUrl: member.openPath }, "en");
  }
  const write = { booked: bookedMail, day_before: soonMail, hour_before: videoMail, moved: movedMail, cancelled: cancelledMail }[mail.kind];
  return write(facts, "en");
}

/** One round: what is due now. Does nothing while booking mail is off. */
export async function sendBookingMails(db: Database, limit = 20, deliver = deliverBookingMail): Promise<{ sent: number; failed: number }> {
  const done = { sent: 0, failed: 0 };
  if (!bookingMailOn()) return done;
  for (const mail of await claimBookingMails(db, limit)) {
    try {
      await deliver(mail.address, writeBookingMail(mail), { idempotencyKey: mail.id });
      await settleBookingMail(db, mail.id, true);
      done.sent += 1;
    } catch {
      console.error("booking_mail_failed", { id: mail.id, kind: mail.kind });
      await settleBookingMail(db, mail.id, false);
      done.failed += 1;
    }
  }
  return done;
}
