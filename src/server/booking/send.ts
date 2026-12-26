// The booking queue meets the booking emails: claim what is due, write each in its reader's words, deliver, and say how it went.
import type { BookingMail } from "../../lib/booking";
import type { Database } from "../../db/client";
import { bookedMail, cancelledMail, deliverBookingMail, movedMail, newMemberMail, soonMail, teamMail, videoMail, type BookingFacts, type BookingPlace } from "../booking-email";
import { claimBookingMails, settleBookingMail } from "./mail";

/** The words and links of one queued mail. The team member's mails carry only the address of the booking in Harvest. */
export function writeBookingMail(mail: BookingMail) {
  const b = mail.booking, member = mail.to === "member";
  const place: BookingPlace = b.place === "in_person" ? { kind: "in_person", name: b.address || b.ministry, directions: b.directions }
    : b.place === "phone" ? { kind: "phone", phone: mail.member?.phone ?? null }
      // The team member is given no join link: their button opens the booking.
      : { kind: "video", joinPageUrl: member ? "" : b.join ?? b.manage, site: mail.site };
  const facts: BookingFacts = { ministry: b.ministry, ministryAddress: mail.ministryAddress, member: b.hostName, visitor: mail.visitorName, meeting: b.kind,
    startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt), visitorTimeZone: b.timeZone, memberTimeZone: mail.memberTimeZone, place,
    manageUrl: member ? "" : b.manage, calendarUrl: member ? null : b.calendarFile, reader: mail.to, openUrl: mail.member?.openPath, reminders: mail.reminders };
  if (mail.kind === "team") return teamMail({ ...facts, visitorEmail: mail.member!.visitorEmail, newInPeople: mail.member!.newInPeople, note: mail.member!.note, openUrl: mail.member!.openPath }, "en");
  const by = { booked: bookedMail, day_before: soonMail, hour_before: videoMail, moved: movedMail, new_member: newMemberMail, cancelled: cancelledMail };
  return by[mail.kind](facts, "en");
}

/** Sends what is due now. Nothing is claimed while booking mail is off; a failed one is tried again. */
export async function sendDueBookingMails(db: Database, limit = 50): Promise<{ claimed: number; sent: number }> {
  const due = await claimBookingMails(db, limit);
  let sent = 0;
  for (const mail of due) {
    let done = false;
    try { done = (await deliverBookingMail(mail.address, writeBookingMail(mail), { idempotencyKey: mail.id })).sent; }
    catch { console.error("booking_mail_failed", { id: mail.id }); }
    await settleBookingMail(db, mail.id, done);
    if (done) sent++;
  }
  return { claimed: due.length, sent };
}
