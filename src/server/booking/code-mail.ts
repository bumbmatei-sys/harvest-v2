// The code mail. Nothing is sent from here yet: booking runs in synthetic mode only, where the code goes to the test mailbox file. Builder 7 gives it its
// look and its sender; this is the one place it is sent from.
import { appendFile } from "node:fs/promises";

export type BookingCodeMail = { to: string; code: string; ministry: string; /** What the code is for. */ meeting: { kind: string; startsAt: Date; endsAt: Date; timeZone: string } };
export type BookingCodeSender = (mail: BookingCodeMail) => Promise<void>;
/** Writes the code to a local file only when a test mailbox is configured and never in production. */
export const syntheticBookingCodes: BookingCodeSender = async (mail) => {
  const mailbox = process.env.HARVEST_E2E_MAILBOX;
  if (!mailbox || process.env.NODE_ENV === "production") return;
  await appendFile(`${mailbox}.booking-codes`, `${JSON.stringify(mail)}\n`, { mode: 0o600 });
};
