// What the code mail is given. It is written and delivered by deliverBookingCode (../booking-email).
export type BookingCodeMail = { to: string; code: string; ministry: string; /** What the code is for. */ meeting: { kind: string; startsAt: Date; endsAt: Date; timeZone: string } };
export type BookingCodeSender = (mail: BookingCodeMail) => Promise<void>;
