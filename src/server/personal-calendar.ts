import "server-only";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { listPersonalEventsWithMine } from "./personal-events";
import { listPrayedBetween } from "./personal-prayers";
import { listReminders, reminderRange, type Reminder } from "./personal-reminders";

export type CalendarEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; location: string | null; href?: string; rsvp: "going" | "maybe" | "waitlisted" };
export type CalendarPrayer = { id: string; title: string; day: string };
export type PersonalCalendar = { events: CalendarEvent[]; reminders: Reminder[]; prayers: CalendarPrayer[] };

/**
 * The person's calendar for a range of days: the published events they answered going, maybe or waitlisted to (as the
 * Events tab reads them), their private reminders, and the prayers they prayed on those days (the day a prayer was last marked "I prayed today"). Events are left out while Events are off. The range is the person's calendar days; events are read with one day of margin
 * either side so a time zone never drops one at the edge, and the screen places each by its own start.
 */
export async function personalCalendar(db: Database, userId: string, raw: { from: string; to: string }): Promise<PersonalCalendar> {
  const parsed = reminderRange.safeParse(raw);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const { from, to } = parsed.data, day = 86_400_000;
  const [reminders, prayers, events] = await Promise.all([
    listReminders(db, userId, { from, to }),
    listPrayedBetween(db, userId, { from, to }),
    listPersonalEventsWithMine(db, userId, { from: new Date(Date.parse(`${from}T00:00:00Z`) - day).toISOString(), to: new Date(Date.parse(`${to}T00:00:00Z`) + 2 * day).toISOString() }),
  ]);
  return {
    reminders, prayers,
    events: (events ?? []).flatMap(({ event, href }) => event.status === "published" && event.rsvp && event.rsvp !== "not_going" ? [{
      id: event.id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, timeZone: event.timeZone, location: event.location ?? null,
      href: href ?? undefined, rsvp: event.rsvp,
    }] : []).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}
